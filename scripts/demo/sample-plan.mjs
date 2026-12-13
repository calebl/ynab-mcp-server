// Made-up YNAB plan for the demo. Every payee, amount and balance here is
// invented: it is not anyone's real budget. Dates are laid out relative to
// the day the demo runs, so the reports always have recent months to show,
// and amounts come from a seeded generator, so a rerun on the same day gives
// the same numbers.
//
// Amounts follow the YNAB API: milliunits (1000 = $1.00), outflows negative.

export const SAMPLE_PLAN_ID = "5a3b1e00-0000-4000-8000-00000000d3e0";
export const SAMPLE_PLAN_NAME = "Sample Plan (made-up data)";

const ACCOUNTS = {
  checking: { id: "acct-sample-checking", name: "Checking", type: "checking", balance: 1_840_270 },
  savings: { id: "acct-sample-savings", name: "Savings", type: "savings", balance: 1_200_000 },
  visa: { id: "acct-sample-visa", name: "Visa", type: "creditCard", balance: -612_480 },
};

const CATEGORIES = {
  rta: { id: "cat-rta", name: "Inflow: Ready to Assign" },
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
};

/** Small seeded PRNG (mulberry32), so the data is stable for a given day. */
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const iso = (date) => date.toISOString().slice(0, 10);
const addDays = (date, days) => new Date(date.getTime() + days * 86_400_000);
const utcDay = (y, m, d) => new Date(Date.UTC(y, m, d));
/** Amount in milliunits, rounded to whole cents. */
const cents = (dollars) => Math.round(dollars * 100) * 10;

/**
 * Builds the sample plan as of `today` (a Date at UTC midnight).
 * Returns the API-shaped records the mock serves.
 */
export function buildSamplePlan(today = utcDay(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate())) {
  const random = seeded(Number(iso(today).replaceAll("-", "")));
  const between = (lo, hi) => lo + (hi - lo) * random();
  const start = addDays(today, -400);
  const transactions = [];
  let sequence = 0;

  function add(date, account, amount, payee, category, extra = {}) {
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
      payee_id: `payee-${payee.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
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

  function transfer(date, from, to, dollars) {
    add(date, from, -cents(dollars), `Transfer : ${to.name}`, null, { transfer_account_id: to.id });
    add(date, to, cents(dollars), `Transfer : ${from.name}`, null, { transfer_account_id: from.id });
  }

  const { checking, savings, visa } = ACCOUNTS;
  const c = CATEGORIES;

  // Paychecks every other Friday, anchored to a fixed Friday so the series
  // lines up with the scheduled paycheck below.
  const payAnchor = utcDay(2026, 0, 9);
  const daysFromAnchor = Math.round((start - payAnchor) / 86_400_000);
  let payday = addDays(payAnchor, Math.ceil(daysFromAnchor / 14) * 14);
  for (; payday <= today; payday = addDays(payday, 14)) {
    add(payday, checking, cents(2450), "Example Co Payroll", c.rta);
  }

  // Month-by-month bills and subscriptions.
  const firstMonth = utcDay(start.getUTCFullYear(), start.getUTCMonth(), 1);
  for (let m = firstMonth; m <= today; m = utcDay(m.getUTCFullYear(), m.getUTCMonth() + 1, 1)) {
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
  for (let m = firstMonth; m <= today; m = utcDay(m.getUTCFullYear(), m.getUTCMonth() + 1, 1)) {
    const busier = m.getTime() === lastFullMonth.getTime();
    const holidays = [10, 11].includes(m.getUTCMonth());
    const visits = (count, account, lo, hi, payee, category) => {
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

  transactions.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));

  // Monthly totals the way YNAB reports them: income into Ready to Assign,
  // activity as the sum of categorized outflows and inflows.
  const months = [];
  for (let m = firstMonth; m <= today; m = utcDay(m.getUTCFullYear(), m.getUTCMonth() + 1, 1)) {
    const key = iso(m).slice(0, 7);
    const inMonth = transactions.filter((t) => t.date.startsWith(key) && !t.transfer_account_id);
    const income = inMonth.filter((t) => t.category_id === c.rta.id).reduce((sum, t) => sum + t.amount, 0);
    const activity = inMonth.filter((t) => t.category_id && t.category_id !== c.rta.id).reduce((sum, t) => sum + t.amount, 0);
    const budgeted = Math.round(-activity / 50_000) * 50_000 + 100_000;
    months.push({
      month: iso(m),
      note: null,
      income,
      budgeted,
      activity,
      to_be_budgeted: Math.max(income - budgeted, 0),
      age_of_money: 24,
      deleted: false,
    });
  }

  // What is scheduled in YNAB, for the balance forecast. Subscriptions are
  // left unscheduled on purpose: finding them is what detect_recurring is for.
  const nextOnDay = (day) => {
    const thisMonth = utcDay(today.getUTCFullYear(), today.getUTCMonth(), day);
    return iso(thisMonth >= today ? thisMonth : utcDay(today.getUTCFullYear(), today.getUTCMonth() + 1, day));
  };
  let nextPayday = payday;
  while (nextPayday < today) nextPayday = addDays(nextPayday, 14);
  const schedule = (id, frequency, dateNext, account, dollars, payee, category, extra = {}) => ({
    id: `sched-sample-${id}`,
    date_first: iso(addDays(today, -365)),
    date_next: dateNext,
    frequency,
    amount: cents(dollars),
    memo: null,
    flag_color: null,
    account_id: account.id,
    account_name: account.name,
    payee_id: `payee-${id}`,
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
    schedule("card-payment", "monthly", nextOnDay(20), checking, -850, "Transfer : Visa", null, { transfer_account_id: visa.id }),
    schedule("savings", "monthly", nextOnDay(2), checking, -200, "Transfer : Savings", null, { transfer_account_id: savings.id }),
  ];

  const accounts = Object.values(ACCOUNTS).map((account) => ({
    id: account.id,
    name: account.name,
    type: account.type,
    on_budget: true,
    closed: false,
    note: null,
    balance: account.balance,
    cleared_balance: account.balance,
    uncleared_balance: 0,
    transfer_payee_id: `payee-transfer-${account.id}`,
    direct_import_linked: false,
    direct_import_in_error: false,
    deleted: false,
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

  return { plan, settings: { date_format, currency_format }, accounts, transactions, months, scheduled };
}
