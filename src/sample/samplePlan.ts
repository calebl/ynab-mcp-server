// A made-up YNAB plan for sample mode (`--sample`) and the demo in docs/demo.
// Every payee, amount and balance here is invented: it is not anyone's real
// budget. Dates are laid out relative to the day it is built, so the reports
// always have recent months to show, and amounts come from a seeded
// generator, so a rebuild on the same day gives the same numbers.
//
// Records follow the YNAB API's JSON: amounts in milliunits (1000 = $1.00),
// outflows negative.

import { SAMPLE_PLAN_ID, SAMPLE_PLAN_NAME } from "./constants.js";

export { SAMPLE_PLAN_ID, SAMPLE_PLAN_NAME };

type Json = Record<string, unknown>;

interface AccountSeed { id: string; name: string; type: string; balance: number }
interface CategorySeed { id: string; name: string }

export interface SampleTransaction extends Json {
  id: string;
  date: string;
  amount: number;
  approved: boolean;
  account_id: string;
  payee_id: string;
  payee_name: string;
  category_id: string | null;
  category_name: string | null;
  transfer_account_id: string | null;
}

export interface SampleCategory extends Json {
  id: string;
  name: string;
  category_group_id: string;
  category_group_name: string;
  budgeted: number;
  activity: number;
  balance: number;
}

export interface SampleMonth extends Json {
  month: string;
  income: number;
  budgeted: number;
  activity: number;
  to_be_budgeted: number;
  /** The month's categories, as the month detail endpoint returns them. */
  categories: SampleCategory[];
}

export interface SamplePlan {
  plan: Json;
  settings: Json;
  accounts: Json[];
  payees: Json[];
  /** Category groups with their categories as of the current month. */
  categoryGroups: Json[];
  transactions: SampleTransaction[];
  months: SampleMonth[];
  scheduled: Json[];
}

const ACCOUNTS = {
  checking: { id: "acct-sample-checking", name: "Checking", type: "checking", balance: 1_840_270 },
  // Savings holds the rest of what the plan has assigned: see `accounts` in buildSamplePlan.
  savings: { id: "acct-sample-savings", name: "Savings", type: "savings", balance: 0 },
  visa: { id: "acct-sample-visa", name: "Visa", type: "creditCard", balance: -612_480 },
} satisfies Record<string, AccountSeed>;

const CATEGORIES = {
  rta: { id: "cat-rta", name: "Inflow: Ready to Assign" },
  uncategorized: { id: "cat-uncategorized", name: "Uncategorized" },
  rent: { id: "cat-rent", name: "Rent" },
  groceries: { id: "cat-groceries", name: "Groceries" },
  dining: { id: "cat-dining", name: "Dining Out" },
  utilities: { id: "cat-utilities", name: "Utilities" },
  phone: { id: "cat-phone", name: "Phone" },
  transport: { id: "cat-transport", name: "Gas & Transit" },
  subscriptions: { id: "cat-subscriptions", name: "Subscriptions" },
  fitness: { id: "cat-fitness", name: "Fitness" },
  shopping: { id: "cat-shopping", name: "Shopping" },
  insurance: { id: "cat-insurance", name: "Car Insurance" },
  emergency: { id: "cat-emergency", name: "Emergency Fund" },
  vacation: { id: "cat-vacation", name: "Vacation" },
} satisfies Record<string, CategorySeed>;

/**
 * Groups in display order. Each category says what is assigned to it a month:
 * a fixed amount (dollars), "lastMonth" (what was spent last month, rounded up
 * to $10, so a month that runs over shows as overspent), or "rest" (what is
 * left of the month's income, less a small amount kept in Ready to Assign).
 * Also its goal and its balance before the first month.
 */
interface CategoryPlan {
  category: CategorySeed;
  assigned: number | "lastMonth" | "rest";
  opening?: number;
  goal?: { type: "NEED" | "TB" | "TBD"; target: number; dateInMonths?: number };
}
const GROUPS: Array<{ id: string; name: string; internal?: boolean; categories: CategoryPlan[] }> = [
  {
    id: "group-internal",
    name: "Internal Master Category",
    internal: true,
    categories: [{ category: CATEGORIES.rta, assigned: 0 }, { category: CATEGORIES.uncategorized, assigned: 0 }],
  },
  {
    id: "group-bills",
    name: "Bills",
    categories: [
      { category: CATEGORIES.rent, assigned: 1650 },
      { category: CATEGORIES.utilities, assigned: "lastMonth" },
      { category: CATEGORIES.phone, assigned: 65 },
      { category: CATEGORIES.insurance, assigned: 90, opening: 450, goal: { type: "TB", target: 540 } },
    ],
  },
  {
    id: "group-everyday",
    name: "Everyday",
    categories: [
      { category: CATEGORIES.groceries, assigned: "lastMonth", goal: { type: "NEED", target: 650 } },
      { category: CATEGORIES.dining, assigned: "lastMonth" },
      { category: CATEGORIES.transport, assigned: "lastMonth" },
      { category: CATEGORIES.shopping, assigned: "lastMonth" },
    ],
  },
  {
    id: "group-fun",
    name: "Subscriptions & Fun",
    categories: [
      { category: CATEGORIES.subscriptions, assigned: "lastMonth" },
      { category: CATEGORIES.fitness, assigned: 39 },
    ],
  },
  {
    id: "group-savings",
    name: "Savings Goals",
    categories: [
      { category: CATEGORIES.emergency, assigned: "rest", opening: 4000, goal: { type: "TB", target: 40_000 } },
      { category: CATEGORIES.vacation, assigned: 300, opening: 500, goal: { type: "TBD", target: 3000, dateInMonths: 6 } },
    ],
  },
];

/** Small seeded PRNG (mulberry32), so the data is stable for a given day. */
function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const iso = (date: Date) => date.toISOString().slice(0, 10);
const addDays = (date: Date, days: number) => new Date(date.getTime() + days * 86_400_000);
const utcDay = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d));
/** Amount in milliunits, rounded to whole cents. */
const cents = (dollars: number) => Math.round(dollars * 100) * 10;
const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-");
const payeeId = (name: string) => `payee-${slug(name)}`;
const transferPayeeId = (account: AccountSeed) => `payee-transfer-${account.id}`;

/** Today at UTC midnight. */
export function sampleToday(now = new Date()): Date {
  return utcDay(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
}

/**
 * Builds the sample plan as of `today` (a Date at UTC midnight).
 * Returns the API-shaped records sample mode serves.
 */
export function buildSamplePlan(today: Date = sampleToday()): SamplePlan {
  const random = seeded(Number(iso(today).replaceAll("-", "")));
  const between = (lo: number, hi: number) => lo + (hi - lo) * random();
  const start = addDays(today, -400);
  const transactions: SampleTransaction[] = [];
  let sequence = 0;

  function add(date: Date, account: AccountSeed, amount: number, payee: string, category: CategorySeed | null, extra: Partial<SampleTransaction> = {}) {
    if (date > today || date < start) return;
    sequence += 1;
    transactions.push({
      id: `txn-sample-${String(sequence).padStart(4, "0")}`,
      date: iso(date),
      amount,
      memo: null,
      cleared: date > addDays(today, -3) ? "uncleared" : "cleared",
      approved: true,
      flag_color: null,
      account_id: account.id,
      account_name: account.name,
      payee_id: payeeId(payee),
      payee_name: payee,
      category_id: category?.id ?? null,
      category_name: category?.name ?? null,
      transfer_account_id: null,
      transfer_transaction_id: null,
      matched_transaction_id: null,
      import_id: null,
      deleted: false,
      subtransactions: [],
      ...extra,
    });
  }

  function transfer(date: Date, from: AccountSeed, to: AccountSeed, dollars: number) {
    add(date, from, -cents(dollars), `Transfer : ${to.name}`, null, { transfer_account_id: to.id, payee_id: transferPayeeId(to) });
    add(date, to, cents(dollars), `Transfer : ${from.name}`, null, { transfer_account_id: from.id, payee_id: transferPayeeId(from) });
  }

  const { checking, savings, visa } = ACCOUNTS;
  const c = CATEGORIES;

  // Paychecks every other Friday, anchored to a fixed Friday so the series
  // lines up with the scheduled paycheck below.
  const payAnchor = utcDay(2026, 0, 9);
  const daysFromAnchor = Math.round((start.getTime() - payAnchor.getTime()) / 86_400_000);
  let payday = addDays(payAnchor, Math.ceil(daysFromAnchor / 14) * 14);
  for (; payday <= today; payday = addDays(payday, 14)) {
    add(payday, checking, cents(2450), "Example Co Payroll", c.rta);
  }

  // Month-by-month bills and subscriptions.
  const firstMonth = utcDay(start.getUTCFullYear(), start.getUTCMonth(), 1);
  const eachMonth = function* () {
    for (let m = firstMonth; m <= today; m = utcDay(m.getUTCFullYear(), m.getUTCMonth() + 1, 1)) yield m;
  };
  for (const m of eachMonth()) {
    const y = m.getUTCFullYear();
    const mo = m.getUTCMonth();
    const monthsAgo = (today.getUTCFullYear() - y) * 12 + (today.getUTCMonth() - mo);

    add(utcDay(y, mo, 1), checking, -cents(1650), "Maple Street Apartments", c.rent);
    transfer(utcDay(y, mo, 2), checking, savings, 200);
    add(utcDay(y, mo, 3), visa, -cents(39), "FitLife Gym", c.fitness);
    add(utcDay(y, mo, 8), checking, -cents(between(92, 100)), "City Power & Light", c.utilities);
    add(utcDay(y, mo, 9), visa, -cents(12), "Daily Ledger News", c.subscriptions);
    add(utcDay(y, mo, 12), visa, -cents(60), "Lakeside Internet", c.utilities);
    add(utcDay(y, mo, 14), visa, -cents(15.49), "StreamBox", c.subscriptions);
    add(utcDay(y, mo, 18), visa, -cents(65), "Bluecell Mobile", c.phone);
    add(utcDay(y, mo, 22), visa, -cents(10.99), "TuneWave Music", c.subscriptions);
    add(utcDay(y, mo, 27), visa, -cents(2.99), "CloudVault Storage", c.subscriptions);
    // A subscription that stopped a few months ago.
    if (monthsAgo >= 4) add(utcDay(y, mo, 5), visa, -cents(4.99), "PuzzleDaily", c.subscriptions);
    // Card payment from checking, a transfer: not spending.
    transfer(utcDay(y, mo, 20), checking, visa, Math.round(between(780, 940)));
  }

  // Car insurance twice a year.
  for (const date of [addDays(today, -172), addDays(today, -355)]) {
    add(date, checking, -cents(540), "Harbor Auto Insurance", c.insurance);
  }

  // Day-to-day spending: a set number of visits a month on random days, so
  // the months differ by amounts rather than by luck. Dining out climbs in
  // the last full month, for the trend report to find.
  const lastFullMonth = utcDay(today.getUTCFullYear(), today.getUTCMonth() - 1, 1);
  for (let week = addDays(start, 3); week <= today; week = addDays(week, 7)) {
    add(addDays(week, Math.floor(between(-2, 3))), visa, -cents(between(96, 158)), "Fresh Market", c.groceries);
  }
  for (const m of eachMonth()) {
    const busier = m.getTime() === lastFullMonth.getTime();
    const holidays = [10, 11].includes(m.getUTCMonth());
    const visits = (count: number, account: AccountSeed, lo: number, hi: number, payee: string, category: CategorySeed) => {
      for (let i = 0; i < count; i += 1) {
        add(utcDay(m.getUTCFullYear(), m.getUTCMonth(), 1 + Math.floor(between(0, 28))), account, -cents(between(lo, hi)), payee, category);
      }
    };
    visits(3, visa, 9, 42, "Corner Grocery", c.groceries);
    visits(9, visa, 4.25, 7.1, "Corner Coffee", c.dining);
    visits(busier ? 5 : 3, visa, 16, 32, "Taco Spot", c.dining);
    visits(busier ? 3 : 2, visa, 32, 52, "Noodle House", c.dining);
    visits(3, visa, 38, 56, "QuickFuel", c.transport);
    visits(2, checking, 2.75, 2.75, "Metro Transit", c.transport);
    visits(holidays ? 5 : 3, visa, 18, 84, "Online Marketplace", c.shopping);
  }

  // A trip paid from the Vacation savings.
  add(addDays(today, -150), visa, -cents(1860), "Coastline Air", c.vacation);
  add(addDays(today, -146), visa, -cents(940), "Seaside Inn", c.vacation);

  // Something left to tidy, as in a real plan: yesterday's purchase has no
  // category yet and is not approved.
  add(addDays(today, -1), visa, -cents(38.47), "Hardware Haven", null, { approved: false });

  transactions.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));

  // The month's categories the way YNAB reports them: what was assigned,
  // the categorized activity, and a balance that carries a positive amount
  // into the next month (an overspent cash category starts again at zero).
  // The first month assigns just what was spent, so no category starts out
  // with a month of history missing.
  const months: SampleMonth[] = [];
  const balances = new Map<string, number>();
  const spentLastMonth = new Map<string, number>();
  for (const group of GROUPS) {
    for (const plan of group.categories) balances.set(plan.category.id, cents(plan.opening ?? 0));
  }
  const currentMonth = iso(utcDay(today.getUTCFullYear(), today.getUTCMonth(), 1));
  const KEEP_UNASSIGNED = cents(50);
  let readyToAssign = cents(250);
  for (const m of eachMonth()) {
    const key = iso(m).slice(0, 7);
    const first = m.getTime() === firstMonth.getTime();
    const running = iso(m) === currentMonth;
    const inMonth = transactions.filter((t) => t.date.startsWith(key) && !t.transfer_account_id);
    const activityOf = (categoryId: string | null) =>
      inMonth.filter((t) => t.category_id === categoryId).reduce((sum, t) => sum + t.amount, 0);
    const income = activityOf(c.rta.id);

    const rows = GROUPS.flatMap((group) => group.categories.map((plan) => {
      const { category } = plan;
      const activity = category.id === c.uncategorized.id ? activityOf(null) : activityOf(category.id);
      let budgeted = 0;
      if (group.internal) budgeted = 0;
      else if (first && plan.assigned !== "rest" && !plan.opening) budgeted = Math.max(0, -activity);
      else if (plan.assigned === "lastMonth") budgeted = Math.ceil((spentLastMonth.get(category.id) ?? 0) / 10_000) * 10_000;
      else if (typeof plan.assigned === "number") budgeted = cents(plan.assigned);
      spentLastMonth.set(category.id, Math.max(0, -activity));
      return { group, plan, activity, budgeted };
    }));
    // The rest of the month's income goes to savings. The month still running
    // has only the paychecks so far, so it assigns a set amount instead.
    const others = rows.reduce((sum, row) => sum + row.budgeted, 0);
    for (const row of rows) {
      if (row.plan.assigned === "rest") row.budgeted = running ? cents(1000) : Math.max(0, income - others - KEEP_UNASSIGNED);
    }

    const categories: SampleCategory[] = rows.map(({ group, plan, activity, budgeted }) => {
      const { category, goal } = plan;
      const balance = group.internal ? activity : Math.max(balances.get(category.id) ?? 0, 0) + budgeted + activity;
      balances.set(category.id, balance);
      return {
        id: category.id,
        category_group_id: group.id,
        category_group_name: group.name,
        name: category.name,
        hidden: false,
        internal: group.internal === true,
        note: null,
        budgeted,
        activity: category.id === c.rta.id ? income : activity,
        balance,
        ...goalFields(goal, budgeted, balance, m),
        deleted: false,
      };
    });

    const budgeted = categories.reduce((sum, category) => sum + category.budgeted, 0);
    const activity = categories
      .filter((category) => category.id !== c.rta.id)
      .reduce((sum, category) => sum + category.activity, 0);
    readyToAssign = Math.max(readyToAssign + income - budgeted, 0);
    const rta = categories.find((category) => category.id === c.rta.id);
    if (rta) rta.balance = readyToAssign;
    months.push({
      month: iso(m),
      note: null,
      income,
      budgeted,
      activity,
      to_be_budgeted: readyToAssign,
      age_of_money: 24,
      deleted: false,
      categories,
    });
  }

  // What is scheduled in YNAB, for the balance forecast. Subscriptions are
  // left unscheduled on purpose: finding them is what detect_recurring is for.
  const nextOnDay = (day: number) => {
    const thisMonth = utcDay(today.getUTCFullYear(), today.getUTCMonth(), day);
    return iso(thisMonth >= today ? thisMonth : utcDay(today.getUTCFullYear(), today.getUTCMonth() + 1, day));
  };
  let nextPayday = payday;
  while (nextPayday < today) nextPayday = addDays(nextPayday, 14);
  const schedule = (id: string, frequency: string, dateNext: string, account: AccountSeed, dollars: number, payee: string, category: CategorySeed | null, extra: Json = {}) => ({
    id: `sched-sample-${id}`,
    date_first: iso(addDays(today, -365)),
    date_next: dateNext,
    frequency,
    amount: cents(dollars),
    memo: null,
    flag_color: null,
    account_id: account.id,
    account_name: account.name,
    payee_id: payeeId(payee),
    payee_name: payee,
    category_id: category?.id ?? null,
    category_name: category?.name ?? null,
    transfer_account_id: null,
    deleted: false,
    subtransactions: [],
    ...extra,
  });
  const scheduled = [
    schedule("payroll", "everyOtherWeek", iso(nextPayday), checking, 2450, "Example Co Payroll", c.rta),
    schedule("rent", "monthly", nextOnDay(1), checking, -1650, "Maple Street Apartments", c.rent),
    schedule("power", "monthly", nextOnDay(8), checking, -98, "City Power & Light", c.utilities),
    schedule("internet", "monthly", nextOnDay(12), visa, -60, "Lakeside Internet", c.utilities),
    schedule("phone", "monthly", nextOnDay(18), visa, -65, "Bluecell Mobile", c.phone),
    schedule("gym", "monthly", nextOnDay(3), visa, -39, "FitLife Gym", c.fitness),
    schedule("insurance", "twiceAYear", iso(addDays(today, 9)), checking, -540, "Harbor Auto Insurance", c.insurance),
    schedule("card-payment", "monthly", nextOnDay(20), checking, -850, "Transfer : Visa", null, { transfer_account_id: visa.id, payee_id: transferPayeeId(visa) }),
    schedule("savings", "monthly", nextOnDay(2), checking, -200, "Transfer : Savings", null, { transfer_account_id: savings.id, payee_id: transferPayeeId(savings) }),
  ];

  // The accounts hold what the plan holds, as in YNAB: the on-budget
  // accounts, net of the card's balance, add up to Ready to Assign plus every
  // category's balance this month. Checking and the card are set; Savings
  // holds the rest, so the money the categories (and the year in review)
  // say was kept is really there.
  const held = months[months.length - 1].categories.reduce((sum, category) => sum + category.balance, 0);
  const balanceOf = (account: AccountSeed) =>
    account.id === savings.id ? held - checking.balance - visa.balance : account.balance;
  const accounts = Object.values(ACCOUNTS).map((account) => ({
    id: account.id,
    name: account.name,
    type: account.type,
    on_budget: true,
    closed: false,
    note: null,
    balance: balanceOf(account),
    cleared_balance: balanceOf(account),
    uncleared_balance: 0,
    transfer_payee_id: transferPayeeId(account),
    direct_import_linked: false,
    direct_import_in_error: false,
    deleted: false,
  }));

  // Every payee the transactions and schedule name, transfer payees included.
  const payeeRows = new Map<string, Json>();
  for (const row of [...transactions, ...scheduled]) {
    if (payeeRows.has(row.payee_id)) continue;
    payeeRows.set(row.payee_id, {
      id: row.payee_id,
      name: row.payee_name,
      transfer_account_id: row.transfer_account_id ?? null,
      deleted: false,
    });
  }
  const payees = [...payeeRows.values()].sort((a, b) => String(a.name).localeCompare(String(b.name)));

  const current = months[months.length - 1].categories;
  const categoryGroups = GROUPS.map((group) => ({
    id: group.id,
    name: group.name,
    hidden: false,
    deleted: false,
    categories: current.filter((category) => category.category_group_id === group.id),
  }));

  const currency_format = {
    iso_code: "USD",
    example_format: "123,456.78",
    decimal_digits: 2,
    decimal_separator: ".",
    symbol_first: true,
    group_separator: ",",
    currency_symbol: "$",
    display_symbol: true,
  };
  const date_format = { format: "MM/DD/YYYY" };

  const plan = {
    id: SAMPLE_PLAN_ID,
    name: SAMPLE_PLAN_NAME,
    last_modified_on: `${iso(today)}T00:00:00Z`,
    first_month: months[0].month,
    last_month: months[months.length - 1].month,
    date_format,
    currency_format,
  };

  return { plan, settings: { date_format, currency_format }, accounts, payees, categoryGroups, transactions, months, scheduled };
}

/** Goal fields for a category in a month, in the API's shape. */
function goalFields(goal: CategoryPlan["goal"], budgeted: number, balance: number, month: Date): Json {
  if (!goal) return { goal_type: null };
  const target = cents(goal.target);
  const percent = (part: number) => Math.max(0, Math.min(100, Math.round((part / target) * 100)));
  if (goal.type === "NEED") {
    return {
      goal_type: "NEED",
      goal_cadence: 1,
      goal_cadence_frequency: 1,
      goal_target: target,
      goal_percentage_complete: percent(budgeted),
      goal_under_funded: Math.max(0, target - budgeted),
      goal_needs_whole_amount: true,
    };
  }
  const targetMonth = goal.dateInMonths === undefined
    ? null
    : iso(utcDay(month.getUTCFullYear(), month.getUTCMonth() + goal.dateInMonths, 1));
  return {
    goal_type: goal.type,
    goal_target: target,
    goal_target_month: targetMonth,
    goal_target_date: targetMonth,
    goal_percentage_complete: percent(balance),
    goal_under_funded: 0,
    goal_overall_funded: Math.max(0, balance),
    goal_overall_left: Math.max(0, target - balance),
  };
}
