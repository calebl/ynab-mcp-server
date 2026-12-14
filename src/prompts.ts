import { z } from "zod";

import { todayUtc } from "./tools/dates.js";

/**
 * Ready-made check-ups, served as MCP prompts (prompts/list and prompts/get).
 * Clients show them as commands, e.g. `/monthly-review` in Claude Code or the
 * "+" menu in Claude Desktop, so a new user gets a useful answer without
 * knowing what to ask.
 *
 * Each prompt spells out which read-only tools to call, in what order and with
 * which arguments, then how to present the answer. Dates are worked out here
 * rather than by the model, which helps small local models that are unsure of
 * today's date or of multi-step tool use. No prompt names a tool that writes to
 * YNAB, so every one works in read-only mode.
 */

/** Values a client sends for a prompt's arguments; MCP prompt arguments are strings. */
type PromptArgs = Record<string, string | undefined>;

export interface PromptDefinition {
  name: string;
  title: string;
  description: string;
  /** Zod schemas for the arguments, all optional strings. */
  argsSchema: Record<string, z.ZodType<string | undefined>>;
  /** The user message the prompt expands to, for the given arguments and today's date (UTC, YYYY-MM-DD). */
  text(args: PromptArgs, today: string): string;
}

/** The minimal surface `registerPrompts` needs; the v1 and v2 SDK servers both satisfy it. */
export interface PromptRegistrar {
  registerPrompt(name: string, config: Record<string, unknown>, cb: (args: any) => any): unknown;
}

const MONTH_NAMES = [
  "january", "february", "march", "april", "may", "june",
  "july", "august", "september", "october", "november", "december",
];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** First day of the month `offset` months from the month of `date`. */
function monthStart(date: string, offset = 0): string {
  const [year, month] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1 + offset, 1)).toISOString().slice(0, 10);
}

/** Last day of the month that starts on `first`. */
function monthEnd(first: string): string {
  const [year, month] = first.split("-").map(Number);
  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
}

function monthLabel(first: string): string {
  const [year, month] = first.split("-").map(Number);
  const name = MONTH_NAMES[month - 1];
  return `${name[0].toUpperCase()}${name.slice(1)} ${year}`;
}

/**
 * The first day of the month a user's text names, or null when it names none.
 * Accepts "2026-11", "2026-11-15", "this month", "last month", "November",
 * "nov 2025" and the like. A month name with no year means its latest
 * occurrence up to the current month.
 */
export function parseMonth(value: string | undefined, today: string): string | null {
  const text = (value ?? "").trim().toLowerCase().replace(/\s+/g, " ");
  if (["", "current", "this", "this month", "current month", "now"].includes(text)) return monthStart(today);
  if (["last", "last month", "previous", "previous month", "prior month"].includes(text)) return monthStart(today, -1);

  const iso = text.match(/^(\d{4})-(\d{2})(?:-(\d{2}))?$/);
  if (iso) {
    const month = Number(iso[2]);
    const day = iso[3] === undefined ? 1 : Number(iso[3]);
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;
    return `${iso[1]}-${iso[2]}-01`;
  }

  const named = text.match(/^([a-z]+)\.?(?:,? (\d{4}))?$/);
  if (named) {
    const index = MONTH_NAMES.findIndex((name) => named[1].length >= 3 && name.startsWith(named[1]));
    if (index < 0) return null;
    const mm = String(index + 1).padStart(2, "0");
    if (named[2]) return `${named[2]}-${mm}-01`;
    const thisYear = Number(today.slice(0, 4));
    const candidate = `${thisYear}-${mm}-01`;
    return candidate <= monthStart(today) ? candidate : `${thisYear - 1}-${mm}-01`;
  }
  return null;
}

/** A month the reports can cover: named, and not after the current month. */
function isReportableMonth(value: string | undefined): boolean {
  const today = todayUtc();
  const first = parseMonth(value, today);
  return first !== null && first <= monthStart(today);
}

/** A whole number of days, 1 to 365, as the forecast takes. */
function isDayCount(value: string): boolean {
  return /^\d{1,3}$/.test(value.trim()) && Number(value) >= 1 && Number(value) <= 365;
}

/**
 * A whole number of months, 3 to 24. Two months hold only one full month
 * besides the current one, so nothing could be compared and every category
 * would read as steady.
 */
function isMonthCount(value: string): boolean {
  return /^\d{1,2}$/.test(value.trim()) && Number(value) >= 3 && Number(value) <= 24;
}

const monthArg = z.string()
  .refine(isReportableMonth, "Use a month like 2026-11, November or \"last month\", no later than the current month.")
  .optional()
  .describe("Which month, e.g. 2026-11, November or \"last month\" (optional; defaults to the current month)");

const planArg = z.string().max(200)
  .optional()
  .describe("Plan name or id (optional; defaults to your default plan)");

const accountArg = z.string().max(200)
  .optional()
  .describe("Account name or id, e.g. Checking (optional; defaults to all open budget accounts)");

const daysArg = z.string()
  .refine((value) => value.trim() === "" || isDayCount(value), "Use a whole number of days from 1 to 365.")
  .optional()
  .describe("How many days ahead to look, 1 to 365 (optional; defaults to 30)");

const monthsArg = z.string()
  .refine((value) => value.trim() === "" || isMonthCount(value), "Use a whole number of months from 3 to 24.")
  .optional()
  .describe("How many months to compare, 3 to 24 (optional; defaults to 6)");

/** Prompt text quotes user-given names as JSON strings, so quotes or newlines in them can't break the layout. */
const quote = (value: string) => JSON.stringify(value.trim());

/** True when the value is used as a plan id as-is rather than looked up by name. */
function isPlanId(value: string): boolean {
  const trimmed = value.trim();
  return UUID.test(trimmed) || trimmed === "last-used" || trimmed === "default";
}

/** One tool call in a prompt's steps, with an optional instruction after it. */
type Step = [tool: string, args: Record<string, unknown>, then?: string];

/**
 * Builds the numbered tool steps. With a plan id, it goes into every call;
 * with a plan name, a first step looks the id up.
 */
function steps(plan: string | undefined, calls: Step[]): string {
  const lines: string[] = [];
  const given = plan?.trim();
  const planId = given && isPlanId(given) ? given : undefined;
  if (given && !planId) {
    lines.push(`Call ynab_list_plans. Take the id of the plan whose name best matches ${quote(given)}: every call below needs it as "planId".`);
  }
  for (const [tool, args, then] of calls) {
    const withPlan = given && !planId ? `, plus the "planId" from step 1` : "";
    lines.push(`Call ${tool} with ${JSON.stringify(planId ? { planId, ...args } : args)}${withPlan}.${then ? ` ${then}` : ""}`);
  }
  return lines.map((line, index) => `${index + 1}. ${line}`).join("\n");
}

const READ_ONLY_RULES = [
  "Rules:",
  "- Only read. Don't call any tool that creates, changes or deletes anything in YNAB, and don't offer to unless I ask.",
  "- Amounts from these tools are already in the budget's currency (not milliunits). Round to whole units where that reads better.",
  "- If a tool says no plan is set or the plan can't be found, call ynab_list_plans and ask me which plan to use.",
  "- Keep it short and plain: no preamble, no repeating these instructions.",
].join("\n");

function compose(...parts: string[]): string {
  return [...parts, READ_ONLY_RULES].join("\n\n");
}

/** Month bounds for a report: up to today for the current month. */
function monthRange(month: string | undefined, today: string) {
  const first = parseMonth(month, today) ?? monthStart(today);
  const last = monthEnd(first);
  const current = first === monthStart(today);
  return { first, until: current ? today : last, label: monthLabel(first), current };
}

export const prompts: PromptDefinition[] = [
  {
    name: "monthly-review",
    title: "Monthly review",
    description: "Where the money went in a month, against what you assigned: totals, top categories and payees, and anything that went over.",
    argsSchema: { month: monthArg, plan: planArg },
    text(args, today) {
      const { first, until, label, current } = monthRange(args.month, today);
      const range = { sinceDate: first, untilDate: until };
      return compose(
        `Give me a monthly review of my YNAB budget for ${label} (${first} to ${until}${current ? ", the month so far" : ""}).`,
        "Steps, in this order:\n" + steps(args.plan, [
          ["ynab_plan_summary", { month: first, budgetVsActuals: true }],
          ["ynab_spending_by_category", { ...range, limit: 10 }],
          ["ynab_spending_by_payee", { ...range, limit: 5 }],
        ]),
        [
          "Then answer in under 200 words:",
          "- First line: the month's income, how much I spent and how much I assigned, from \"income\" and budget_vs_actuals.totals in the plan summary (activity is negative for spending: show it as a positive amount spent), and whether I spent more or less than I assigned.",
          "- My top 5 spending categories with amounts: the first 5 that ynab_spending_by_category lists, in its order, bills and rent included. Mark each within or over budget using its balance in the plan summary.",
          "- My top 5 payees with amounts, from ynab_spending_by_payee.",
          "- Overspent categories: each one in the plan summary's \"overspent\" list, with how far below zero its balance is. If the list is empty, say nothing went over.",
          "- End with one or two short observations worth acting on.",
        ].join("\n"),
      );
    },
  },
  {
    name: "overspending-check",
    title: "Overspending check",
    description: "Which categories are over budget this month, and where the money to cover them could come from.",
    argsSchema: { month: monthArg, plan: planArg },
    text(args, today) {
      const { first, label } = monthRange(args.month, today);
      return compose(
        `Check my YNAB budget for overspending in ${label}.`,
        "Steps:\n" + steps(args.plan, [
          ["ynab_plan_summary", { month: first, budgetVsActuals: true }],
        ]),
        [
          "Then answer in under 150 words:",
          "- If the \"overspent\" list is empty, say so in one line, then name up to 3 categories from budget_vs_actuals whose percent_used is 90 or more, as ones close to running out. Stop there.",
          "- Otherwise list each overspent category, worst first: its name and how far below zero its balance is.",
          "- Then suggest how to cover them, each move written as: Move <amount> from <source> to <overspent category>. If ready_to_assign is above zero, cover from Ready to Assign first, as far as it goes. Only then suggest moves from categories in \"positive_balance\" with money left over, leaving out \"Inflow: Ready to Assign\", credit card payment categories, and categories that look like savings or bills still due.",
          "- End with one line saying these are only suggestions and nothing has been moved.",
        ].join("\n"),
      );
    },
  },
  {
    name: "subscription-audit",
    title: "Subscription audit",
    description: "Recurring charges found in the last year of transactions, what they cost per year, and which to review.",
    argsSchema: { plan: planArg },
    text(args) {
      return compose(
        "Audit the subscriptions and other recurring charges in my YNAB budget.",
        "Steps, in this order:\n" + steps(args.plan, [
          ["ynab_detect_recurring", {}],
          ["ynab_list_scheduled_transactions", {}],
        ]),
        [
          "Then answer in under 250 words. First set aside the rows with possibly_lapsed true: they appear only under \"Possibly stopped\", never in the count, total or table.",
          "- First line: how many recurring charges are active, counting only rows with possibly_lapsed false (\"count\" includes stopped ones), and what they cost per year in total (annual_cost_active).",
          "- A table of the active rows only, highest annual_cost first: payee, cadence, latest_amount, annual_cost, next_expected_date.",
          "- Price rises: rows whose latest_amount is more than 5% above typical_amount, or \"none\".",
          "- Not scheduled in YNAB: active rows with already_scheduled false, so they won't show in a forecast.",
          "- Possibly stopped: rows with possibly_lapsed true, with their last_date.",
          "- End with up to 3 short questions about the most expensive active charges that look optional, such as streaming, apps, news or memberships (not rent, utilities, phone, insurance or loans), each as: Still using <payee_name>? <annual_cost> a year.",
          "- Say in one line that these are found from transaction history and may include charges that aren't subscriptions.",
        ].join("\n"),
      );
    },
  },
  {
    name: "cash-flow-check",
    title: "Cash-flow check",
    description: "The lowest balance ahead from your scheduled transactions, when it comes, and what drives it.",
    argsSchema: { days: daysArg, account: accountArg, plan: planArg },
    text(args) {
      const days = args.days?.trim() ? Number(args.days) : 30;
      const account = args.account?.trim();
      const forecast: Record<string, unknown> = { days, limit: 100 };
      const lookups: Step[] = [];
      if (account && UUID.test(account)) {
        forecast.accountIds = [account];
      } else if (account) {
        lookups.push(["ynab_list_accounts", {}, `Take the id of the open account whose name best matches ${quote(account)}, and pass it in the next call as "accountIds": ["<that id>"].`]);
      }
      return compose(
        `Check my cash flow for the next ${days} days${account ? ` in my ${quote(account)} account` : ""}: will my balance dip too low?`,
        "Steps, in this order:\n" + steps(args.plan, [
          ...lookups,
          ["ynab_balance_forecast", forecast],
          ["ynab_cash_flow", { months: 4 }],
        ]),
        [
          "Then answer in under 150 words:",
          "- First line: the lowest balance ahead and its date, from low_point. If it is below zero, say so plainly as a warning.",
          "- The starting_balance today and the ending_balance on until_date.",
          "- Up to 5 of the biggest outflows in \"events\" on or before the low point's date, with dates and amounts.",
          "- Any overdue_schedules, if the forecast lists them.",
          "- One line from ynab_cash_flow: average_monthly_net, the average over average_months full months, as a monthly surplus or shortfall. If the only month listed is marked partial, say it covers this month so far.",
          "- Remind me in one line that the forecast only counts transactions scheduled in YNAB.",
        ].join("\n"),
      );
    },
  },
  {
    name: "spending-trends",
    title: "Spending trends",
    description: "Which spending categories are rising or falling, month by month.",
    argsSchema: { months: monthsArg, plan: planArg },
    text(args, today) {
      const months = args.months?.trim() ? Number(args.months) : 6;
      const lastFull = monthLabel(monthStart(today, -1));
      return compose(
        `Show me how my spending has changed over the last ${months} months.`,
        "Steps:\n" + steps(args.plan, [
          ["ynab_spending_by_category", { monthly: true, months, limit: 15 }],
        ]),
        [
          `Then answer in under 150 words. The last full month is ${lastFull}: its amount is the second-to-last number in monthly_totals (the last one is the current month so far). change_pct compares ${lastFull} with the average of the earlier full months.`,
          `- Rising: categories with change_pct of 20 or more, biggest rise first, each with its ${lastFull} amount, its average_monthly and its change_pct.`,
          "- Falling: categories with change_pct of -20 or less, the same way.",
          "- My 3 biggest categories by average_monthly.",
          "- If nothing moved by 20% either way, say spending was steady.",
        ].join("\n"),
      );
    },
  },
];

export interface RegisterPromptsOptions {
  /** Today's date in UTC (YYYY-MM-DD); for tests. */
  today?: () => string;
}

/** The text a prompt expands to, as prompts/get returns it. */
export function getPromptResult(prompt: PromptDefinition, args: PromptArgs, today: string) {
  return {
    description: prompt.description,
    messages: [{ role: "user" as const, content: { type: "text" as const, text: prompt.text(args, today) } }],
  };
}

/** Register every check-up prompt against a server instance. */
export function registerPrompts(server: PromptRegistrar, options: RegisterPromptsOptions = {}) {
  const today = options.today ?? todayUtc;
  for (const prompt of prompts) {
    server.registerPrompt(prompt.name, {
      title: prompt.title,
      description: prompt.description,
      argsSchema: prompt.argsSchema,
    }, (args: PromptArgs) => getPromptResult(prompt, args ?? {}, today()));
  }
  return prompts.length;
}
