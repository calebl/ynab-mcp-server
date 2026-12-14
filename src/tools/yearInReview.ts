import * as ynab from "ynab";
import { daysBetween } from "./dates.js";
import { DEFAULT_DECIMAL_DIGITS, toDollars } from "./money.js";
import { findRecurring, payeeKey } from "./recurring.js";
import { flattenTransactions, round2, UNCATEGORIZED, type SpendingEntry, type TransactionLine } from "./spending.js";

/**
 * Builds the year-in-review report from data already read from YNAB. Pure: no
 * API calls and no clock, so every rule here can be tested on fixed data.
 *
 * How money is counted, given YNAB's data model:
 * - Amounts stay in milliunits until the very end, then go through toDollars.
 * - Only on-budget accounts count. Tracking accounts move with markets and
 *   loans, not with spending.
 * - Income is what lands in Inflow: Ready to Assign. Spending is everything
 *   else that carries a category (or none, as Uncategorized), net of refunds
 *   into the same category. Uncategorized money coming in is neither until it
 *   is categorized, and the report says so.
 * - A transfer between two on-budget accounts (credit card payments too) has
 *   no category and is neither. Money sent to a tracking account, such as a
 *   mortgage payment, leaves the budget: YNAB wants a category for it, so it
 *   is spending, as in YNAB's own reports (Uncategorized if it has none).
 * - Splits count through their parts; deleted rows and parts are dropped.
 * - Starting balances and balance adjustments correct balances: neither.
 */

/** The parts of a plan's currency format the report uses. */
export interface CurrencyFormatLike {
  iso_code?: string;
  decimal_digits?: number;
  decimal_separator?: string;
  group_separator?: string;
  currency_symbol?: string;
  symbol_first?: boolean;
  display_symbol?: boolean;
}

export interface ReviewInput {
  year: number;
  /** Today's date (UTC), which ends a year that is still running. */
  today: string;
  /**
   * Transactions from 1 January two years before `year`: the year before is compared,
   * and a bill paid once a year needs three payments to count as recurring.
   */
  transactions: ynab.TransactionDetail[];
  /** Null when YNAB did not return them: every account then counts as on budget. */
  accounts: ynab.Account[] | null;
  /** Every month of the plan, as GET /months gives them; null when unavailable. */
  monthSummaries: ynab.MonthSummary[] | null;
  /** The plan's months within the year, with categories; null when unavailable. */
  monthDetails: ynab.MonthDetail[] | null;
  currency: CurrencyFormatLike | null;
  /** How many categories, payees and recurring charges to list. */
  topN: number;
}

/** YNAB's built-in payees for corrections: neither income nor spending (see the SKILL notes: matched by name). */
const ADJUSTMENT_PAYEES = new Set(["Starting Balance", "Manual Balance Adjustment", "Reconciliation Balance Adjustment"]);
const CREDIT_CARD_PAYMENTS = "Credit Card Payments";
const INTERNAL_GROUPS = new Set(["Internal Master Category", CREDIT_CARD_PAYMENTS]);
const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const DAYS_PER_MONTH = 365.25 / 12;
/** How far apart, in percent, two charges may be and still be the same bill (as in findRecurring). */
const RECURRING_TOLERANCE_PCT = 10;
/** Days between two payments of a yearly bill, as findRecurring's yearly cadence allows. */
const YEARLY_MIN_DAYS = 350;
const YEARLY_MAX_DAYS = 380;
const monthKey = (date: string) => `${date.slice(0, 7)}-01`;
const monthName = (date: string) => MONTH_NAMES[Number(date.slice(5, 7)) - 1];
const shortDate = (date: string) => `${monthName(date).slice(0, 3)} ${Number(date.slice(8, 10))}`;

function lastDayOfMonth(month: string): string {
  const [year, mon] = month.split("-").map(Number);
  return new Date(Date.UTC(year, mon, 0)).toISOString().slice(0, 10);
}

/**
 * The plan's first month: from YNAB's month list, or, when that could not be
 * read, the month of the earliest transaction. Null when there is neither.
 */
export function firstPlanMonth(summaries: ynab.MonthSummary[] | null, transactions: ynab.TransactionDetail[]): string | null {
  if (summaries) {
    return summaries.filter((month) => !month.deleted).map((month) => month.month).sort()[0] ?? null;
  }
  const dates = transactions.filter((transaction) => !transaction.deleted).map((transaction) => transaction.date).sort();
  return dates.length > 0 ? monthKey(dates[0]) : null;
}

/** The year a review covers when none is given: the year just ended during January, otherwise this one. */
export function defaultYear(today: string): number {
  const year = Number(today.slice(0, 4));
  return today.slice(5, 7) === "01" ? year - 1 : year;
}

/** The same day one year earlier; 29 February becomes 28 February. */
function yearEarlier(date: string): string {
  const shifted = `${Number(date.slice(0, 4)) - 1}${date.slice(4)}`;
  return shifted.endsWith("-02-29") ? `${shifted.slice(0, 8)}28` : shifted;
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

function pct(part: number, whole: number): number | null {
  return whole > 0 ? round2((part / whole) * 100) : null;
}

/** Formats milliunits in the plan's currency, in whole units from 100 up. */
export function moneyFormatter(currency: CurrencyFormatLike | null) {
  const digits = Math.min(Math.max(currency?.decimal_digits ?? DEFAULT_DECIMAL_DIGITS, 0), 3);
  const groupSeparator = currency?.group_separator ?? ",";
  const decimalSeparator = currency?.decimal_separator ?? ".";
  const symbol = currency && currency.display_symbol !== false ? currency.currency_symbol ?? "" : "";

  return (milliunits: number): string => {
    const value = toDollars(Math.abs(milliunits), digits);
    const shown = value >= 100 ? Math.round(value).toFixed(0) : value.toFixed(digits);
    const [whole, fraction] = shown.split(".");
    const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, groupSeparator);
    const number = fraction ? `${grouped}${decimalSeparator}${fraction}` : grouped;
    const body = !symbol ? number : currency?.symbol_first === false ? `${number}${symbol}` : `${symbol}${number}`;
    return milliunits < 0 ? `-${body}` : body;
  };
}

interface Totals {
  outflow: number;
  inflow: number;
}
const net = (totals: Totals) => totals.outflow - totals.inflow;

interface CategoryTotals extends Totals {
  name: string;
  lines: number;
}

interface PayeeTotals extends Totals {
  name: string;
  visits: Set<string>;
}

/** Sorts and sums the lines of one period. */
function summarize(lines: TransactionLine[], isIncome: (line: TransactionLine) => boolean) {
  let income = 0;
  const spending: Totals = { outflow: 0, inflow: 0 };
  const categories = new Map<string, CategoryTotals>();
  const payees = new Map<string, PayeeTotals>();
  const months = new Map<string, { income: number; spending: Totals }>();
  const spendDays = new Set<string>();
  const spendTransactions = new Set<string>();
  const uncategorized = { transactions: new Set<string>(), outflow: 0 };
  const uncategorizedInflows = { transactions: new Set<string>(), inflow: 0 };

  for (const line of lines) {
    const month = months.get(monthKey(line.date)) ?? { income: 0, spending: { outflow: 0, inflow: 0 } };
    months.set(monthKey(line.date), month);

    if (isIncome(line)) {
      income += line.amountMilliunits;
      month.income += line.amountMilliunits;
      continue;
    }
    if (line.categoryName === UNCATEGORIZED && line.amountMilliunits > 0) {
      // Money in with no category is neither income nor a refund until it is categorized.
      uncategorizedInflows.transactions.add(line.transactionId);
      uncategorizedInflows.inflow += line.amountMilliunits;
      continue;
    }

    const outflow = Math.max(-line.amountMilliunits, 0);
    const inflow = Math.max(line.amountMilliunits, 0);
    spending.outflow += outflow;
    spending.inflow += inflow;
    month.spending.outflow += outflow;
    month.spending.inflow += inflow;

    // YNAB may give Uncategorized lines its internal category or none: one row either way.
    const categoryKey = line.categoryName === UNCATEGORIZED ? UNCATEGORIZED : line.categoryId ?? `name:${line.categoryName}`;
    const category = categories.get(categoryKey) ?? { name: line.categoryName, outflow: 0, inflow: 0, lines: 0 };
    category.outflow += outflow;
    category.inflow += inflow;
    category.lines += 1;
    categories.set(categoryKey, category);

    if (line.categoryName === UNCATEGORIZED) {
      uncategorized.transactions.add(line.transactionId);
      uncategorized.outflow += outflow;
    }

    if (outflow > 0) {
      spendDays.add(line.date);
      spendTransactions.add(line.transactionId);
    }

    if (line.hasPayee) {
      const key = payeeKey(line.payeeName);
      const payee = payees.get(key) ?? { name: line.payeeName.trim(), outflow: 0, inflow: 0, visits: new Set<string>() };
      payee.outflow += outflow;
      payee.inflow += inflow;
      if (outflow > 0) payee.visits.add(line.transactionId);
      payees.set(key, payee);
    }
  }

  return { income, spending, categories, payees, months, spendDays, spendTransactions, uncategorized, uncategorizedInflows };
}

/** Runs `fn` over `items`, at most `limit` at a time, keeping their order. */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index]);
    }
  });
  await Promise.all(workers);
  return results;
}

export function buildYearInReview(input: ReviewInput) {
  const { year, today, topN } = input;
  const digits = input.currency?.decimal_digits ?? DEFAULT_DECIMAL_DIGITS;
  const amount = (milliunits: number) => toDollars(milliunits, digits);
  const money = moneyFormatter(input.currency);
  const caveats: string[] = [];

  // --- The period ---------------------------------------------------------
  const yearStart = `${year}-01-01`;
  const yearEnd = `${year}-12-31`;
  if (yearStart > today) throw new Error(`${year} has not started yet.`);
  const until = yearEnd < today ? yearEnd : today;

  const planStart = firstPlanMonth(input.monthSummaries, input.transactions);
  if (!input.monthSummaries) caveats.push("YNAB did not return the plan's months, so the review starts at the first transaction it found.");
  if (planStart && planStart > until) {
    throw new Error(`The plan has no months in ${year}: its first month is ${planStart.slice(0, 7)}.`);
  }
  const since = planStart && planStart > yearStart ? planStart : yearStart;
  // The year is running until its last day is over.
  const isPartial = today <= yearEnd;
  const days = daysBetween(since, until) + 1;
  if (isPartial) caveats.push(`${year} is not over: the figures run from ${shortDate(since)} to ${shortDate(until)}.`);
  if (since > yearStart) caveats.push(`The plan starts in ${monthName(since)} ${year}, so earlier months have no data.`);

  // --- Which lines count ----------------------------------------------------
  const offBudget = new Set((input.accounts ?? []).filter((account) => !account.on_budget).map((account) => account.id));
  if (!input.accounts) caveats.push("YNAB did not return the accounts, so tracking accounts could not be left out.");
  if (!input.currency) caveats.push(`YNAB did not return the plan's currency format, so amounts assume ${DEFAULT_DECIMAL_DIGITS} decimal places and carry no symbol.`);

  const rtaIds = new Set<string>();
  const categoryGroups = new Map<string, string | null>();
  for (const detail of input.monthDetails ?? []) {
    for (const category of detail.categories) {
      if (category.internal && category.name.startsWith("Inflow:")) rtaIds.add(category.id);
      categoryGroups.set(category.id, category.category_group_name ?? null);
    }
  }
  const isIncome = (line: TransactionLine) =>
    (line.categoryId !== null && rtaIds.has(line.categoryId)) || line.categoryName.startsWith("Inflow:");

  const budgetLines = flattenTransactions(input.transactions, until).filter((line) =>
    !offBudget.has(line.accountId) &&
    // A transfer between two budget accounts (a card payment too) carries no category and moves no money out.
    // One to a tracking account leaves the budget: YNAB wants a category for it, and without one it is Uncategorized.
    !(line.transferAccountId && line.categoryId === null && !offBudget.has(line.transferAccountId))
  );
  const isAdjustment = (line: TransactionLine) => line.transactionPayeeName !== null && ADJUSTMENT_PAYEES.has(line.transactionPayeeName);
  const counted = budgetLines.filter((line) => !isAdjustment(line));
  const inPeriod = counted.filter((line) => line.date >= since);
  const adjustments = budgetLines.filter((line) => isAdjustment(line) && line.date >= since);
  // Money sent to tracking accounts (a mortgage, a brokerage) counts as spending, as YNAB counts it; part of it may be saving.
  const toTracking = inPeriod
    .filter((line) => line.transferAccountId && offBudget.has(line.transferAccountId) && !isIncome(line))
    .reduce((sum, line) => sum - line.amountMilliunits, 0);
  const current = summarize(inPeriod, isIncome);

  const spent = net(current.spending);
  const saved = current.income - spent;

  // --- Recurring charges, found over this year and the two before ------------
  // The same outflows as spending, so a categorized mortgage transfer can recur too.
  // Each entry remembers its line, so a series can name the very charges it is made of.
  const lineOf = new Map<SpendingEntry, TransactionLine>();
  const outflows: SpendingEntry[] = counted
    .filter((line) => !isIncome(line) && line.amountMilliunits < 0)
    .map((line) => {
      const entry: SpendingEntry = {
        date: line.date,
        amount: amount(-line.amountMilliunits),
        amountMilliunits: -line.amountMilliunits,
        categoryId: line.categoryId,
        categoryName: line.categoryName,
        payeeName: line.payeeName,
        hasPayee: line.hasPayee,
        accountId: line.accountId,
      };
      lineOf.set(entry, line);
      return entry;
    });
  const series = findRecurring(outflows, { minOccurrences: 3, tolerancePct: RECURRING_TOLERANCE_PCT, today: until })
    .map((found) => {
      const charges = found.charges.filter((charge) => charge.date >= since);
      return { found, charges, paid: charges.reduce((sum, charge) => sum + charge.amountMilliunits, 0) };
    })
    .filter((item) => item.charges.length > 0)
    .sort((a, b) => b.paid - a.paid);
  const recurringKeys = new Set(series.map((item) => item.found.key));
  // The charges that belong to a series: a one-time purchase from the same payee is not one of them.
  const recurringLines = new Set(series.flatMap((item) => item.found.charges.map((charge) => lineOf.get(charge)!)));
  const recurringPaid = series.reduce((sum, item) => sum + item.paid, 0);
  const stopped = series
    .filter((item) => item.found.possiblyLapsed)
    .sort((a, b) => b.found.billings.at(-1)!.date.localeCompare(a.found.billings.at(-1)!.date));

  // --- Months ---------------------------------------------------------------
  const details = new Map((input.monthDetails ?? []).filter((detail) => !detail.deleted).map((detail) => [detail.month, detail]));
  const summaries = new Map((input.monthSummaries ?? []).filter((month) => !month.deleted).map((month) => [month.month, month]));
  const monthList: string[] = [];
  for (let month = monthKey(since); month <= until; month = nextMonth(month)) monthList.push(month);
  // A month is complete once its last day is in the period and has passed.
  const isComplete = (month: string) => lastDayOfMonth(month) <= until && lastDayOfMonth(month) < today;

  const planCategories = (detail: ynab.MonthDetail) => detail.categories.filter((category) =>
    !category.deleted && !category.internal && !INTERNAL_GROUPS.has(category.category_group_name ?? "")
  );

  const months = monthList.map((month) => {
    const totals = current.months.get(month) ?? { income: 0, spending: { outflow: 0, inflow: 0 } };
    const detail = details.get(month);
    const categories = detail ? planCategories(detail) : [];
    const complete = isComplete(month);
    return {
      month,
      income: totals.income,
      spent: net(totals.spending),
      assigned: detail ? categories.reduce((sum, category) => sum + category.budgeted, 0) : null,
      planActivity: detail ? categories.reduce((sum, category) => sum + category.activity, 0) : null,
      overspent: detail && complete ? categories.filter((category) => category.balance < 0).length : null,
      ageOfMoney: (detail?.age_of_money ?? summaries.get(month)?.age_of_money) ?? null,
      complete,
    };
  });

  const completeMonths = months.filter((month) => month.complete);
  const kept = (month: { income: number; spent: number }) => month.income - month.spent;
  const byKept = [...completeMonths].sort((a, b) => kept(b) - kept(a));
  // A best and a toughest month only when they differ.
  const keptSpread = byKept.length >= 2 && kept(byKept[0]) > kept(byKept[byKept.length - 1]);
  const bySpent = [...completeMonths].sort((a, b) => b.spent - a.spent);
  const spentSpread = bySpent.length >= 2 && bySpent[0].spent > bySpent[bySpent.length - 1].spent;
  const monthRow = (month: typeof months[number]) => ({
    month: month.month.slice(0, 7),
    income: amount(month.income),
    spent: amount(month.spent),
    saved: amount(month.income - month.spent),
  });

  const ages = months.map((month) => month.ageOfMoney).filter((age): age is number => age !== null);
  const ageOfMoney = ages.length > 0
    ? { start: ages[0], end: ages[ages.length - 1], change_days: ages[ages.length - 1] - ages[0], highest: Math.max(...ages) }
    : null;

  // --- Categories and payees -------------------------------------------------
  const categories = [...current.categories.entries()]
    .map(([key, totals]) => ({ key, totals, spent: net(totals) }))
    .filter((category) => category.spent !== 0)
    .sort((a, b) => b.spent - a.spent);
  // Shares are of the categories that took money: a refund-only category would otherwise push them past 100%.
  const positiveSpent = categories.reduce((sum, category) => sum + Math.max(category.spent, 0), 0);
  const topCategories = categories.filter((category) => category.spent > 0).slice(0, topN).map(({ key, totals, spent: categorySpent }) => ({
    name: totals.name,
    group: categoryGroups.get(key) ?? null,
    spent: amount(categorySpent),
    share_pct: pct(categorySpent, positiveSpent),
    per_month: amount(categorySpent / Math.max(days / DAYS_PER_MONTH, 1)),
    ...(totals.inflow > 0 && { refunds: amount(totals.inflow) }),
  }));

  const payees = [...current.payees.values()].filter((payee) => net(payee) > 0);
  const topPayees = [...payees].sort((a, b) => net(b) - net(a)).slice(0, topN).map((payee) => ({
    name: payee.name,
    spent: amount(net(payee)),
    visits: payee.visits.size,
    recurring: recurringKeys.has(payeeKey(payee.name)),
  }));
  const mostVisited = [...payees].sort((a, b) => b.visits.size - a.visits.size || net(b) - net(a))[0];

  // A yearly bill paid only twice in the history read (a plan under three years old, say) makes no
  // series, but a similar charge at the same payee about a year apart is still no one-off purchase.
  const outflowsByPayee = new Map<string, SpendingEntry[]>();
  for (const entry of outflows) {
    if (!entry.hasPayee) continue;
    const key = payeeKey(entry.payeeName);
    outflowsByPayee.set(key, [...(outflowsByPayee.get(key) ?? []), entry]);
  }
  const repeatsYearly = (line: TransactionLine) => line.hasPayee &&
    (outflowsByPayee.get(payeeKey(line.payeeName)) ?? []).some((other) => {
      const gap = Math.abs(daysBetween(other.date, line.date));
      const low = Math.min(other.amountMilliunits, -line.amountMilliunits);
      const high = Math.max(other.amountMilliunits, -line.amountMilliunits);
      return gap >= YEARLY_MIN_DAYS && gap <= YEARLY_MAX_DAYS && (high - low) * 100 <= low * RECURRING_TOLERANCE_PCT;
    });

  // A purchase, so not a transfer: one to a mortgage or brokerage (tracking) account is money moved, not bought.
  // A split is one purchase: its parts add up, so a big purchase split over categories still counts whole.
  const purchases = new Map<string, TransactionLine[]>();
  for (const line of inPeriod) {
    if (isIncome(line) || line.amountMilliunits >= 0 || line.transferAccountId || recurringLines.has(line) || repeatsYearly(line)) continue;
    purchases.set(line.transactionId, [...(purchases.get(line.transactionId) ?? []), line]);
  }
  const biggestOneOff = [...purchases.values()]
    .map((parts) => {
      const largestFirst = [...parts].sort((a, b) => a.amountMilliunits - b.amountMilliunits);
      // Parts can have payees of their own. When they differ, the purchase is the transaction's,
      // so name its payee; a split with none names every part's payee, largest part first.
      const partPayees = new Map<string, string>();
      for (const part of largestFirst) {
        if (part.hasPayee && !partPayees.has(payeeKey(part.payeeName))) partPayees.set(payeeKey(part.payeeName), part.payeeName.trim());
      }
      const ownPayee = largestFirst[0].transactionPayeeName?.trim();
      const names = [...partPayees.values()];
      const payeeName = names.length > 1 ? ownPayee || names.join(", ") : names[0] ?? largestFirst[0].payeeName;
      return {
        ...largestFirst[0],
        amountMilliunits: parts.reduce((sum, part) => sum + part.amountMilliunits, 0),
        categoryName: [...new Set(largestFirst.map((part) => part.categoryName))].join(", "),
        payeeName,
        hasPayee: names.length > 0,
      };
    })
    .sort((a, b) => a.amountMilliunits - b.amountMilliunits)[0];

  // --- The plan: assigned against spent, from YNAB's month-end figures --------
  let plan = null;
  let untouched: Array<{ name: string; group: string | null; assigned: number; balance: number }> = [];
  if (input.monthDetails && monthList.every((month) => details.has(month))) {
    // A purchase and its refund in one month leave the month's activity at zero: the category was still used.
    const usedCategories = new Set(budgetLines
      .filter((line) => line.date >= since && line.categoryId !== null && line.amountMilliunits !== 0)
      .map((line) => line.categoryId));
    const perCategory = new Map<string, { name: string; group: string | null; assigned: number; activity: number; overspentMonths: number; touched: boolean; balance: number }>();
    for (const month of monthList) {
      for (const category of planCategories(details.get(month)!)) {
        const entry = perCategory.get(category.id) ?? {
          name: category.name, group: category.category_group_name ?? null, assigned: 0, activity: 0, overspentMonths: 0, touched: false, balance: 0,
        };
        entry.assigned += category.budgeted;
        entry.activity += category.activity;
        entry.touched ||= category.activity !== 0 || usedCategories.has(category.id);
        if (isComplete(month) && category.balance < 0) entry.overspentMonths += 1;
        entry.balance = category.balance;
        perCategory.set(category.id, entry);
      }
    }
    const withVariance = completeMonths
      .filter((month) => month.assigned !== null)
      .map((month) => ({ month, variance: month.assigned! + month.planActivity! }))
      .sort((a, b) => b.variance - a.variance);
    const varianceSpread = withVariance.length >= 2 && withVariance[0].variance > withVariance[withVariance.length - 1].variance;
    const varianceRow = (item: typeof withVariance[number]) => ({
      month: item.month.month.slice(0, 7),
      assigned: amount(item.month.assigned!),
      spent: amount(-item.month.planActivity!),
      variance: amount(item.variance),
    });
    const all = [...perCategory.values()];
    untouched = all
      .filter((category) => category.assigned > 0 && !category.touched)
      .sort((a, b) => b.balance - a.balance)
      .slice(0, 3);
    const assigned = all.reduce((sum, category) => sum + category.assigned, 0);
    const activity = all.reduce((sum, category) => sum + category.activity, 0);
    plan = {
      assigned: amount(assigned),
      spent: amount(-activity),
      variance: amount(assigned + activity),
      months_with_overspending: completeMonths.filter((month) => (month.overspent ?? 0) > 0).length,
      complete_months: completeMonths.length,
      best_month_against_plan: varianceSpread ? varianceRow(withVariance[0]) : null,
      worst_month_against_plan: varianceSpread ? varianceRow(withVariance[withVariance.length - 1]) : null,
      most_often_overspent: all
        .filter((category) => category.overspentMonths > 0)
        .sort((a, b) => b.overspentMonths - a.overspentMonths || a.balance - b.balance)
        .slice(0, 3)
        .map((category) => ({ name: category.name, group: category.group, months: category.overspentMonths })),
      untouched: untouched.map((category) => ({ name: category.name, group: category.group, assigned: amount(category.assigned), balance: amount(category.balance) })),
    };
  } else {
    caveats.push("YNAB did not return every month's categories, so the plan figures (assigned against spent) are left out.");
  }

  // --- The same period a year earlier ----------------------------------------
  const previousSince = yearEarlier(since);
  const previousUntil = yearEarlier(until);
  let comparison = null;
  let previousSpentRaw = 0;
  let rise: { name: string; now: number; before: number } | undefined;
  let fall: { name: string; now: number; before: number } | undefined;
  if (planStart && planStart <= monthKey(previousSince)) {
    const previous = summarize(counted.filter((line) => line.date >= previousSince && line.date <= previousUntil), isIncome);
    const previousSpent = net(previous.spending);
    previousSpentRaw = previousSpent;
    const changes = [...new Set([...current.categories.keys(), ...previous.categories.keys()])]
      .map((key) => {
        const now = current.categories.get(key);
        const before = previous.categories.get(key);
        const nowSpent = now ? net(now) : 0;
        const beforeSpent = before ? net(before) : 0;
        return { name: (now ?? before)!.name, now: nowSpent, before: beforeSpent, change: nowSpent - beforeSpent };
      })
      .filter((item) => item.change !== 0);
    const increases = changes.filter((item) => item.change > 0).sort((a, b) => b.change - a.change).slice(0, 3);
    const decreases = changes.filter((item) => item.change < 0).sort((a, b) => a.change - b.change).slice(0, 3);
    [rise, fall] = [increases[0], decreases[0]];
    const changeRow = (item: typeof changes[number]) => ({
      name: item.name,
      previous: amount(item.before),
      current: amount(item.now),
      change: amount(item.change),
      change_pct: item.before > 0 ? round2((item.change / item.before) * 100) : null,
    });
    comparison = {
      year: year - 1,
      since_date: previousSince,
      until_date: previousUntil,
      income: amount(previous.income),
      spent: amount(previousSpent),
      saved: amount(previous.income - previousSpent),
      income_change_pct: previous.income > 0 ? round2(((current.income - previous.income) / previous.income) * 100) : null,
      spent_change_pct: previousSpent > 0 ? round2(((spent - previousSpent) / previousSpent) * 100) : null,
      biggest_increases: increases.map(changeRow),
      biggest_decreases: decreases.map(changeRow),
    };
  } else {
    caveats.push(`No comparison with ${year - 1}: the plan does not cover all of ${previousSince.slice(0, 7)} to ${previousUntil.slice(0, 7)}.`);
  }

  const uncategorizedOut = current.uncategorized.transactions.size;
  if (uncategorizedOut > 0) {
    caveats.push(`${plural(uncategorizedOut, "transaction")} (${money(current.uncategorized.outflow)} out) ${uncategorizedOut === 1 ? "is" : "are"} still uncategorized and count${uncategorizedOut === 1 ? "s" : ""} as Uncategorized spending.`);
  }
  if (toTracking > 0) {
    caveats.push(`${money(toTracking)} went to tracking accounts (such as a mortgage or investments). It counts as spending, as in YNAB, though part of it may be saving.`);
  }
  if (adjustments.length > 0) {
    const adjusted = adjustments.reduce((sum, line) => sum + line.amountMilliunits, 0);
    const count = new Set(adjustments.map((line) => line.transactionId)).size;
    caveats.push(`Starting balances and balance adjustments are left out (${count}, ${money(adjusted)} in all): they correct balances rather than earn or spend.`);
  }
  const uncategorizedIn = current.uncategorizedInflows.transactions.size;
  if (uncategorizedIn > 0) {
    caveats.push(`${plural(uncategorizedIn, "uncategorized inflow")} (${money(current.uncategorizedInflows.inflow)}) ${uncategorizedIn === 1 ? "is" : "are"} left out: categorize them as income or refunds to count them.`);
  }
  if (inPeriod.length === 0) caveats.push(`There are no transactions in ${year} to review.`);

  // --- Facts in plain words ---------------------------------------------------
  const facts: Array<{ id: string; text: string }> = [];
  const fact = (id: string, text: string) => facts.push({ id, text });
  // With refunds above outflows, spending is negative and a savings rate means nothing.
  const savingsRate = current.income > 0 && spent >= 0 ? round2((saved / current.income) * 100) : null;
  const sofar = isPartial ? " so far" : "";

  if (savingsRate !== null && saved >= 0) {
    fact("kept", `You kept ${Math.round(savingsRate!)}% of what came in${sofar}: ${money(saved)} of ${money(current.income)}.`);
  } else if (savingsRate !== null) {
    fact("kept", `You spent ${money(-saved)} more than came in${sofar} (${money(spent)} out, ${money(current.income)} in).`);
  }
  if (categories.length > 0 && categories[0].spent > 0) {
    const top = categories[0];
    fact("top_category", `${top.totals.name} was your biggest category: ${money(top.spent)}, ${Math.round(pct(top.spent, positiveSpent) ?? 0)}% of all spending.`);
  }
  if (mostVisited && mostVisited.visits.size >= 5) {
    const perWeek = mostVisited.visits.size / (days / 7);
    const perMonth = perWeek * (DAYS_PER_MONTH / 7);
    const often = perWeek >= 1.5 ? `about ${Math.round(perWeek)} times a week`
      : perWeek >= 0.9 ? "about once a week"
        : perMonth >= 1.5 ? `about ${Math.round(perMonth)} times a month`
          : perMonth >= 0.75 ? "about once a month" : null;
    fact("most_visited", `You paid ${mostVisited.name} ${mostVisited.visits.size} times${often ? ` (${often})` : ""}: ${money(net(mostVisited))} in all, ${money(mostVisited.outflow / mostVisited.visits.size)} a visit.`);
  }
  if (biggestOneOff) {
    fact("biggest_one_off", `Your biggest one-off purchase was ${money(-biggestOneOff.amountMilliunits)}${biggestOneOff.hasPayee ? ` at ${biggestOneOff.payeeName.trim()}` : ""} on ${shortDate(biggestOneOff.date)} (${biggestOneOff.categoryName}).`);
  }
  if (series.length > 0) {
    fact("recurring", `${plural(series.length, "recurring charge")}, such as bills and subscriptions, took ${money(recurringPaid)}${sofar}: ${Math.round(pct(recurringPaid, current.spending.outflow) ?? 0)}% of the money that went out.`);
  }
  if (stopped.length > 0) {
    const names = stopped.slice(0, 2).map((item) => `${item.found.charges.at(-1)!.payeeName.trim()} (last charged ${shortDate(item.found.billings.at(-1)!.date)})`);
    fact("stopped", `Charges that stopped: ${names.join(" and ")}${stopped.length > 2 ? `, and ${stopped.length - 2} more` : ""}.`);
  }
  const noSpendDays = days - current.spendDays.size;
  if (inPeriod.length > 0 && noSpendDays > 0) {
    fact("no_spend_days", `${noSpendDays} of ${days} days had no spending at all.`);
  }
  if (spentSpread) {
    const most = bySpent[0];
    const least = bySpent[bySpent.length - 1];
    fact("biggest_month", `${monthName(most.month)} was your biggest spending month (${money(most.spent)}); ${monthName(least.month)} the quietest (${money(least.spent)}).`);
  }
  if (ageOfMoney && ages.length >= 2) {
    fact("age_of_money", ageOfMoney.change_days === 0
      ? `Your age of money held at ${ageOfMoney.end} days.`
      : `Your age of money went from ${ageOfMoney.start} to ${ageOfMoney.end} days.`);
  }
  if (comparison && comparison.spent_change_pct !== null && spent > 0) {
    const change = comparison.spent_change_pct;
    const samePeriod = isPartial || since > yearStart ? `the same period of ${year - 1}` : `${year - 1}`;
    const howMuch = Math.round(change) === 0 ? "about the same as" : `${Math.abs(Math.round(change))}% ${change < 0 ? "less" : "more"} than`;
    fact("vs_previous_year", `You spent ${howMuch} in ${samePeriod}: ${money(spent)} against ${money(previousSpentRaw)}.`);
    const changeText = (item: { before: number; now: number }) =>
      `${money(item.before)} to ${money(item.now)}${item.before > 0 ? ` (${item.now >= item.before ? "+" : "-"}${Math.abs(Math.round(((item.now - item.before) / item.before) * 100))}%)` : ""}`;
    if (rise) fact("biggest_rise", `${rise.name} rose the most: ${changeText(rise)}.`);
    if (fall) fact("biggest_drop", `${fall.name} fell the most: ${changeText(fall)}.`);
  }
  if (plan && plan.most_often_overspent[0] && plan.most_often_overspent[0].months >= 2) {
    const [worst, next] = plan.most_often_overspent;
    const alone = !next || next.months < worst.months;
    fact("overspent", `${worst.name} ended ${worst.months} of ${plan.complete_months} months overspent${alone ? ", more than any other category" : ""}.`);
  }
  if (plan && untouched.length > 0) {
    fact("untouched", `Money you set aside and never touched: ${untouched.map((category) => `${category.name} (${money(category.balance)})`).join(", ")}.`);
  }

  // --- A card to share: shares and counts, no amounts ---------------------------
  const lines = [`My ${year} budget year${since > yearStart ? ` from ${monthName(since)}` : ""}${isPartial ? " so far" : ""}`];
  if (savingsRate !== null) lines.push(savingsRate >= 0 ? `Kept ${Math.round(savingsRate)}% of what came in` : `Spent ${Math.round(-savingsRate)}% more than came in`);
  const shares = topCategories.filter((category) => (category.share_pct ?? 0) >= 1).slice(0, 3);
  if (shares.length > 0) lines.push(`Biggest spending: ${shares.map((category) => `${category.name} ${Math.round(category.share_pct!)}%`).join(" · ")}`);
  // No payee names: the most visited one is often a person or a clinic. They stay in the facts.
  if (mostVisited && mostVisited.visits.size >= 5) lines.push(`${mostVisited.visits.size} visits to my most-visited place`);
  if (inPeriod.length > 0 && noSpendDays > 0) lines.push(`${plural(noSpendDays, "no-spend day")}`);
  if (ageOfMoney && ages.length >= 2) {
    lines.push(ageOfMoney.change_days === 0 ? `Age of money: ${ageOfMoney.end} days` : `Age of money: ${ageOfMoney.start} → ${ageOfMoney.end} days`);
  }
  if (comparison?.spent_change_pct != null && spent > 0 && Math.round(comparison.spent_change_pct) !== 0) {
    lines.push(`Spending ${comparison.spent_change_pct < 0 ? "down" : "up"} ${Math.abs(Math.round(comparison.spent_change_pct))}% on ${year - 1}`);
  }
  if (series.length > 0) lines.push(`${plural(series.length, "recurring charge")} found${stopped.length > 0 ? `, ${stopped.length} stopped` : ""}`);

  return {
    year,
    period: { since_date: since, until_date: until, is_partial: isPartial, days, months: monthList.length },
    currency: {
      iso_code: input.currency?.iso_code ?? null,
      symbol: input.currency?.currency_symbol ?? null,
      decimal_digits: digits,
      note: "Amounts are in this plan's currency, in currency units (not milliunits). Never add them to another plan's.",
    },
    headline: {
      income: amount(current.income),
      spent: amount(spent),
      saved: amount(saved),
      savings_rate_pct: savingsRate,
      refunds: amount(current.spending.inflow),
      sent_to_tracking_accounts: amount(toTracking),
      spending_transactions: current.spendTransactions.size,
      average_daily_spend: amount(spent / Math.max(days, 1)),
      no_spend_days: inPeriod.length > 0 ? noSpendDays : null,
      age_of_money: ageOfMoney,
      best_month: keptSpread ? monthRow(byKept[0]) : null,
      toughest_month: keptSpread ? monthRow(byKept[byKept.length - 1]) : null,
      biggest_spending_month: spentSpread ? monthRow(bySpent[0]) : null,
      most_visited_payee: mostVisited
        ? { name: mostVisited.name, visits: mostVisited.visits.size, spent: amount(net(mostVisited)), average_per_visit: amount(mostVisited.outflow / Math.max(mostVisited.visits.size, 1)) }
        : null,
      biggest_one_off: biggestOneOff
        ? { payee: biggestOneOff.hasPayee ? biggestOneOff.payeeName.trim() : null, category: biggestOneOff.categoryName, amount: amount(-biggestOneOff.amountMilliunits), date: biggestOneOff.date }
        : null,
    },
    facts,
    share_card: {
      note: "Shares and counts only, no amounts and no payee names, so it can be posted without showing what you earn or spend.",
      check_before_sharing: "Check the category names before you post this: some people put amounts or private words in them.",
      lines,
    },
    top_categories: topCategories,
    top_payees: topPayees,
    months: months.map((month) => ({
      ...monthRow(month),
      assigned: month.assigned === null ? null : amount(month.assigned),
      overspent_categories: month.overspent,
      age_of_money: month.ageOfMoney,
      complete: month.complete,
    })),
    recurring: {
      count: series.length,
      paid: amount(recurringPaid),
      share_of_outflows_pct: pct(recurringPaid, current.spending.outflow),
      annual_cost_active: amount(series.filter((item) => !item.found.possiblyLapsed).reduce((sum, item) => sum + item.found.annualMilliunits, 0)),
      top: series.slice(0, topN).map((item) => ({
        payee: item.found.charges.at(-1)!.payeeName.trim(),
        category: item.found.charges.at(-1)!.categoryName,
        cadence: item.found.cadence.cadence,
        latest_amount: amount(item.found.billings.at(-1)!.amountMilliunits),
        paid: amount(item.paid),
        charges: item.charges.length,
        stopped: item.found.possiblyLapsed,
      })),
      stopped: stopped.map((item) => ({ payee: item.found.charges.at(-1)!.payeeName.trim(), last_date: item.found.billings.at(-1)!.date })),
    },
    plan,
    compared_with_previous_year: comparison,
    caveats,
    how_counted: [
      "Spending is money out of budget accounts in any category, less refunds into the same category. Income is money into Ready to Assign. Saved is income minus spending.",
      "Transfers between budget accounts, credit card payments included, are neither; money sent to a tracking account (such as a mortgage) is spending. Tracking accounts, starting balances and balance adjustments are left out. Splits count by their parts.",
      "Plan figures are YNAB's month-end numbers per category, without credit card payment and internal categories; a category is overspent when a month ended below zero.",
      "Recurring charges are a heuristic: a payee's similar amounts at a regular spacing, found over this year and the two before.",
    ],
  };
}

function nextMonth(month: string): string {
  const [year, mon] = month.split("-").map(Number);
  return new Date(Date.UTC(year, mon, 1)).toISOString().slice(0, 10);
}
