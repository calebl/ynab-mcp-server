import { describe, it, expect, beforeEach, afterEach, vi, Mock } from 'vitest';
import * as YearInReviewTool from '../tools/YearInReviewTool';
import { defaultYear, moneyFormatter } from '../tools/yearInReview';
import { flattenTransactions } from '../tools/spending';
import { tools } from '../registry';

// Synthetic plan; nothing here comes from a real budget. Every test runs on 2026-12-12.
const TODAY = '2026-12-12';
const PLAN = 'test-plan-id';

const USD = {
  iso_code: 'USD', example_format: '123,456.78', decimal_digits: 2, decimal_separator: '.',
  symbol_first: true, group_separator: ',', currency_symbol: '$', display_symbol: true,
};

const ACCOUNTS = [
  { id: 'checking', name: 'Checking', on_budget: true, deleted: false, closed: false },
  { id: 'visa', name: 'Visa', on_budget: true, deleted: false, closed: false },
  { id: 'mortgage', name: 'Mortgage', on_budget: false, deleted: false, closed: false },
  { id: 'brokerage', name: 'Brokerage', on_budget: false, deleted: false, closed: false },
];

const CATEGORY_NAMES: Record<string, [string, string]> = {
  'cat-rta': ['Inflow: Ready to Assign', 'Internal Master Category'],
  'cat-uncat': ['Uncategorized', 'Internal Master Category'],
  'cat-ccp': ['Visa', 'Credit Card Payments'],
  'cat-groceries': ['Groceries', 'Everyday'],
  'cat-dining': ['Dining Out', 'Everyday'],
  'cat-mortgage': ['Mortgage', 'Bills'],
  'cat-rent': ['Rent', 'Bills'],
  'cat-streaming': ['Streaming', 'Subscriptions'],
  'cat-shopping': ['Shopping', 'Everyday'],
  'cat-hobby': ['Old Hobby', 'Everyday'],
  'cat-vacation': ['Vacation', 'Savings'],
  'cat-empty': ['Never Used', 'Savings'],
  'cat-gone': ['Gone', 'Everyday'],
};

let seq = 0;
function txn(date: string, amount: number, payee: string | null, categoryId: string | null, extra: Record<string, unknown> = {}) {
  return {
    id: `t${++seq}`, date, amount, payee_name: payee, account_id: 'checking', deleted: false,
    category_id: categoryId, category_name: categoryId ? CATEGORY_NAMES[categoryId][0] : null,
    transfer_account_id: null, subtransactions: [], ...extra,
  };
}

function sub(amount: number, categoryId: string | null, extra: Record<string, unknown> = {}) {
  return {
    id: `s${++seq}`, amount, deleted: false, payee_name: null, transfer_account_id: null,
    category_id: categoryId, category_name: categoryId ? CATEGORY_NAMES[categoryId][0] : null, ...extra,
  };
}

/** Plan months from `first` through December 2026, as GET /months returns them. */
function monthsFrom(first: string) {
  const months = [];
  for (let date = new Date(`${first}T00:00:00Z`); date <= new Date('2026-12-01T00:00:00Z'); date.setUTCMonth(date.getUTCMonth() + 1)) {
    const month = date.toISOString().slice(0, 10);
    // Age of money climbs a day a month through 2026: 20 in January, 31 in December.
    const age = month.startsWith('2026-') ? 19 + Number(month.slice(5, 7)) : 18;
    months.push({ month, income: 0, budgeted: 0, activity: 0, to_be_budgeted: 0, age_of_money: age, deleted: false });
  }
  return months;
}

type CategoryRow = { id: string; budgeted?: number; activity?: number; balance?: number; hidden?: boolean; deleted?: boolean };

function category(row: CategoryRow) {
  const [name, group] = CATEGORY_NAMES[row.id];
  return {
    id: row.id, name, category_group_id: `g-${group}`, category_group_name: group,
    hidden: row.hidden ?? false, internal: group === 'Internal Master Category', deleted: row.deleted ?? false,
    budgeted: row.budgeted ?? 0, activity: row.activity ?? 0, balance: row.balance ?? 0,
  };
}

describe('YearInReviewTool', () => {
  let mockApi: {
    plans: { getPlanSettingsById: Mock };
    accounts: { getAccounts: Mock };
    months: { getPlanMonths: Mock; getPlanMonth: Mock };
    transactions: { getTransactions: Mock };
  };
  let monthCategories: (month: string) => CategoryRow[];

  function given(transactions: unknown[], firstMonth = '2025-01-01') {
    mockApi.transactions.getTransactions.mockResolvedValue({ data: { transactions } });
    mockApi.months.getPlanMonths.mockResolvedValue({ data: { months: monthsFrom(firstMonth) } });
  }

  async function review(input: Record<string, unknown> = {}) {
    const result = await YearInReviewTool.execute(input, mockApi as any);
    return JSON.parse(result.content[0].text);
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(`${TODAY}T12:00:00Z`));
    seq = 0;
    monthCategories = () => [{ id: 'cat-rta' }, { id: 'cat-uncat' }, { id: 'cat-groceries' }, { id: 'cat-mortgage' }, { id: 'cat-hobby', hidden: true }];
    mockApi = {
      plans: { getPlanSettingsById: vi.fn().mockResolvedValue({ data: { settings: { currency_format: USD } } }) },
      accounts: { getAccounts: vi.fn().mockResolvedValue({ data: { accounts: ACCOUNTS } }) },
      months: {
        getPlanMonths: vi.fn(),
        getPlanMonth: vi.fn(async (_plan: string, month: string) => ({
          data: { month: { month, income: 0, budgeted: 0, activity: 0, to_be_budgeted: 0, deleted: false, categories: monthCategories(month).map(category) } },
        })),
      },
      transactions: { getTransactions: vi.fn() },
    };
    given([]);
    process.env.YNAB_PLAN_ID = PLAN;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('is registered as a read-only tool', () => {
    const entry = tools.find((tool) => tool.module.name === 'ynab_year_in_review');
    expect(entry?.writes).toBe(false);
    expect(entry?.destructive).toBeFalsy();
  });

  it('reads this year and the two before in one transactions request, plus one request per month: 16 at most', async () => {
    await review({ year: 2026 });

    expect(mockApi.transactions.getTransactions).toHaveBeenCalledTimes(1);
    expect(mockApi.transactions.getTransactions).toHaveBeenCalledWith(PLAN, '2024-01-01', TODAY);
    expect(mockApi.plans.getPlanSettingsById).toHaveBeenCalledTimes(1);
    expect(mockApi.accounts.getAccounts).toHaveBeenCalledTimes(1);
    expect(mockApi.months.getPlanMonths).toHaveBeenCalledTimes(1);
    expect(mockApi.months.getPlanMonth.mock.calls.map(([, month]) => month)).toEqual([
      '2026-01-01', '2026-02-01', '2026-03-01', '2026-04-01', '2026-05-01', '2026-06-01',
      '2026-07-01', '2026-08-01', '2026-09-01', '2026-10-01', '2026-11-01', '2026-12-01',
    ]);
  });

  it('counts income and spending the way YNAB means them', async () => {
    given([
      // A new account's opening balance, and a balance adjustment, are neither income nor spending.
      txn('2026-01-02', 5_000_000, 'Starting Balance', 'cat-rta'),
      txn('2026-05-31', -250_000, 'Reconciliation Balance Adjustment', 'cat-rta'),
      txn('2026-01-15', 3_000_000, 'Employer', 'cat-rta'),
      txn('2026-02-15', 3_000_000, 'Employer', 'cat-rta'),
      txn('2026-01-05', -100_000, 'Fresh Market', 'cat-groceries', { account_id: 'visa' }),
      txn('2026-02-05', -150_000, 'Fresh Market', 'cat-groceries', { account_id: 'visa' }),
      // A refund comes off the category's spending.
      txn('2026-02-06', 20_000, 'Fresh Market', 'cat-groceries', { account_id: 'visa' }),
      // A split counts through its parts; the deleted part is gone.
      txn('2026-01-10', -80_000, 'Big Box', null, {
        subtransactions: [sub(-50_000, 'cat-groceries'), sub(-30_000, 'cat-dining'), sub(-7_000, 'cat-dining', { deleted: true })],
      }),
      // A credit card payment is a transfer between budget accounts: not spending.
      txn('2026-01-20', -150_000, 'Transfer : Visa', null, { transfer_account_id: 'visa' }),
      txn('2026-01-20', 150_000, 'Transfer : Checking', null, { account_id: 'visa', transfer_account_id: 'checking' }),
      // A categorized transfer to a tracking account is spending; the tracking side is not.
      txn('2026-01-01', -1_000_000, 'Transfer : Mortgage', 'cat-mortgage', { transfer_account_id: 'mortgage' }),
      txn('2026-01-01', 1_000_000, 'Transfer : Checking', null, { account_id: 'mortgage', transfer_account_id: 'checking' }),
      // A tracking account's own movements are left out.
      txn('2026-03-31', -500_000, 'Manual Balance Adjustment', null, { account_id: 'brokerage' }),
      txn('2026-03-01', -999_000, 'Fresh Market', 'cat-groceries', { deleted: true }),
      txn('2026-04-01', -25_000, 'Mystery', null),
      // Spending in a category hidden since (see monthCategories) still counts.
      txn('2026-02-10', -60_000, 'Hobby Shop', 'cat-hobby', { account_id: 'visa' }),
      // Last year: only in the comparison.
      txn('2025-06-01', -70_000, 'Fresh Market', 'cat-groceries'),
    ]);

    const response = await review({ year: 2026 });

    // Groceries 100 + 150 - 20 + 50 = 280; Dining 30; Mortgage 1000; Uncategorized 25; Old Hobby 60.
    expect(response.headline).toMatchObject({
      income: 6000,
      spent: 1395,
      saved: 4605,
      savings_rate_pct: 76.75,
      refunds: 20,
      spending_transactions: 6,
      sent_to_tracking_accounts: 1000,
    });
    expect(response.top_categories.map((c: any) => [c.name, c.spent])).toEqual([
      ['Mortgage', 1000], ['Groceries', 280], ['Old Hobby', 60], ['Dining Out', 30], ['Uncategorized', 25],
    ]);
    expect(response.top_categories[0]).toMatchObject({ group: 'Bills', share_pct: 71.68 });
    expect(response.top_categories[1].refunds).toBe(20);
    expect(response.months[0]).toMatchObject({ month: '2026-01', income: 3000, spent: 1180, saved: 1820 });
    expect(response.caveats).toContain('1 transaction ($25.00 out) is still uncategorized and counts as Uncategorized spending.');
    expect(response.caveats).toContain('$1,000 went to tracking accounts (such as a mortgage or investments). It counts as spending, as in YNAB, though part of it may be saving.');
    expect(response.caveats).toContain('Starting balances and balance adjustments are left out (2, $4,750 in all): they correct balances rather than earn or spend.');
    expect(response.top_categories[2]).toMatchObject({ name: 'Old Hobby', group: 'Everyday' });
    expect(response.facts.find((f: any) => f.id === 'kept').text).toBe('You kept 77% of what came in so far: $4,605 of $6,000.');
    expect(response.facts.find((f: any) => f.id === 'top_category').text).toBe('Mortgage was your biggest category: $1,000, 72% of all spending.');
  });

  it('reviews a year still running up to today, and leaves the running month out of best and worst', async () => {
    // Every month brings in 1000 and spends 500, except March (900 spent), May (100 spent)
    // and December, still running, with a 2000 spend.
    const spend: Record<number, number> = { 3: -900_000, 5: -100_000, 12: -2_000_000 };
    given(Array.from({ length: 12 }, (_, i) => [
      txn(`2026-${String(i + 1).padStart(2, '0')}-01`, 1_000_000, 'Employer', 'cat-rta'),
      txn(`2026-${String(i + 1).padStart(2, '0')}-02`, spend[i + 1] ?? -500_000, 'Fresh Market', 'cat-groceries'),
    ]).flat());

    const response = await review();

    expect(response.year).toBe(2026);
    expect(response.period).toEqual({ since_date: '2026-01-01', until_date: TODAY, is_partial: true, days: 346, months: 12 });
    expect(response.caveats[0]).toBe('2026 is not over: the figures run from Jan 1 to Dec 12.');
    expect(response.months.at(-1)).toMatchObject({ month: '2026-12', complete: false, overspent_categories: null });
    expect(response.months.at(-2)).toMatchObject({ month: '2026-11', complete: true });
    // December's big spend is still running, so it is not the toughest month.
    expect(response.headline.best_month).toEqual({ month: '2026-05', income: 1000, spent: 100, saved: 900 });
    expect(response.headline.toughest_month).toEqual({ month: '2026-03', income: 1000, spent: 900, saved: 100 });
    expect(response.headline.biggest_spending_month.month).toBe('2026-03');
    expect(response.headline.age_of_money).toEqual({ start: 20, end: 31, change_days: 11, highest: 31 });
    expect(response.facts.find((f: any) => f.id === 'age_of_money').text).toBe('Your age of money went from 20 to 31 days.');
  });

  it('defaults to the year just ended during January', async () => {
    expect(defaultYear('2027-01-05')).toBe(2026);
    expect(defaultYear('2026-12-12')).toBe(2026);
    expect(defaultYear('2026-02-01')).toBe(2026);

    vi.setSystemTime(new Date('2027-01-05T12:00:00Z'));
    const response = await review();

    expect(response.year).toBe(2026);
    expect(mockApi.transactions.getTransactions).toHaveBeenCalledWith(PLAN, '2024-01-01', '2026-12-31');
    expect(response.period.is_partial).toBe(false);
  });

  it('compares a full year with the year before, category by category', async () => {
    given([
      txn('2024-02-01', 1_000_000, 'Employer', 'cat-rta'),
      txn('2024-02-02', -100_000, 'Fresh Market', 'cat-groceries'),
      txn('2024-02-03', -80_000, 'Taco Spot', 'cat-dining'),
      txn('2025-02-01', 1_000_000, 'Employer', 'cat-rta'),
      txn('2025-02-02', -150_000, 'Fresh Market', 'cat-groceries'),
      txn('2025-02-03', -20_000, 'Taco Spot', 'cat-dining'),
    ], '2024-01-01');

    const response = await review({ year: 2025 });

    expect(mockApi.transactions.getTransactions).toHaveBeenCalledWith(PLAN, '2023-01-01', '2025-12-31');
    expect(response.period).toMatchObject({ since_date: '2025-01-01', until_date: '2025-12-31', is_partial: false, days: 365 });
    expect(response.compared_with_previous_year).toMatchObject({
      year: 2024, since_date: '2024-01-01', until_date: '2024-12-31',
      income: 1000, spent: 180, saved: 820, income_change_pct: 0, spent_change_pct: -5.56,
      biggest_increases: [{ name: 'Groceries', previous: 100, current: 150, change: 50, change_pct: 50 }],
      biggest_decreases: [{ name: 'Dining Out', previous: 80, current: 20, change: -60, change_pct: -75 }],
    });
    const texts = response.facts.map((f: any) => f.text);
    expect(texts).toContain('You spent 6% less than in 2024: $170 against $180.');
    expect(texts).toContain('Groceries rose the most: $100 to $150 (+50%).');
    expect(texts).toContain('Dining Out fell the most: $80.00 to $20.00 (-75%).');
    expect(response.share_card.lines).toContain('Spending down 6% on 2024');
  });

  it('starts at the first month of a plan begun during the year, and skips the comparison', async () => {
    given([txn('2026-04-03', -40_000, 'Fresh Market', 'cat-groceries')], '2026-04-01');

    const response = await review({ year: 2026 });

    expect(response.period).toMatchObject({ since_date: '2026-04-01', months: 9 });
    expect(mockApi.months.getPlanMonth).toHaveBeenCalledTimes(9);
    expect(response.compared_with_previous_year).toBeNull();
    expect(response.caveats).toContain('The plan starts in April 2026, so earlier months have no data.');
    expect(response.share_card.lines[0]).toBe('My 2026 budget year from April so far');
    expect(response.caveats).toContain('No comparison with 2025: the plan does not cover all of 2025-04 to 2025-12.');
  });

  it('treats 31 December as part of a year still running', async () => {
    vi.setSystemTime(new Date('2026-12-31T12:00:00Z'));
    const response = await review({ year: 2026 });

    expect(response.period).toMatchObject({ until_date: '2026-12-31', is_partial: true, days: 365 });
    expect(response.months.at(-1).complete).toBe(false);
    expect(response.caveats[0]).toBe('2026 is not over: the figures run from Jan 1 to Dec 31.');
  });

  it('compares a running year with the same days a year earlier, 29 February included', async () => {
    vi.setSystemTime(new Date('2028-02-29T12:00:00Z'));
    given([
      txn('2027-02-10', -100_000, 'Fresh Market', 'cat-groceries'),
      // After the same day last year: outside the comparison.
      txn('2027-03-01', -500_000, 'Fresh Market', 'cat-groceries'),
      txn('2028-02-10', -120_000, 'Fresh Market', 'cat-groceries'),
    ], '2026-01-01');

    const response = await review({ year: 2028 });

    expect(response.compared_with_previous_year).toMatchObject({ since_date: '2027-01-01', until_date: '2027-02-28', spent: 100, spent_change_pct: 20 });
    expect(response.facts.map((f: any) => f.text)).toContain('You spent 20% more than in the same period of 2027: $120 against $100.');
  });

  it('names no best or toughest month when the months are alike', async () => {
    given(Array.from({ length: 11 }, (_, i) => txn(`2026-${String(i + 1).padStart(2, '0')}-02`, -500_000, 'Fresh Market', 'cat-groceries')));

    const response = await review({ year: 2026 });

    expect(response.headline.best_month).toBeNull();
    expect(response.headline.toughest_month).toBeNull();
    expect(response.headline.biggest_spending_month).toBeNull();
    expect(response.facts.map((f: any) => f.id)).not.toContain('biggest_month');
  });

  it('says plainly when more went out than came in', async () => {
    given([txn('2026-02-01', 1_000_000, 'Employer', 'cat-rta'), txn('2026-02-02', -1_250_000, 'Garage', 'cat-groceries')]);

    const response = await review({ year: 2026 });

    expect(response.headline).toMatchObject({ saved: -250, savings_rate_pct: -25 });
    expect(response.facts[0].text).toBe('You spent $250 more than came in so far ($1,250 out, $1,000 in).');
    expect(response.share_card.lines[1]).toBe('Spent 25% more than came in');
  });

  it('keeps uncategorized money coming in apart, and counts an uncategorized transfer to a tracking account', async () => {
    given([
      txn('2026-02-01', 3_000_000, 'Employer', null),
      txn('2026-02-02', -1_000_000, 'Fresh Market', 'cat-groceries'),
      // Refunds alone in a category must not push shares past 100%.
      txn('2026-02-03', 60_000, 'Electronics Shop', 'cat-shopping'),
      txn('2026-02-04', -500_000, 'Transfer : Brokerage', null, { transfer_account_id: 'brokerage' }),
    ]);

    const response = await review({ year: 2026 });

    expect(response.headline).toMatchObject({ income: 0, spent: 1440, refunds: 60, savings_rate_pct: null });
    expect(response.top_categories.map((c: any) => [c.name, c.spent, c.share_pct])).toEqual([['Groceries', 1000, 66.67], ['Uncategorized', 500, 33.33]]);
    expect(response.caveats).toContain('1 uncategorized inflow ($3,000) is left out: categorize them as income or refunds to count them.');
    expect(response.caveats).toContain('1 transaction ($500 out) is still uncategorized and counts as Uncategorized spending.');
    expect(response.facts.map((f: any) => f.id)).not.toContain('kept');
  });

  it('leaves out the "kept" fact and the comparison when refunds exceed spending', async () => {
    given([
      txn('2025-03-01', -100_000, 'Fresh Market', 'cat-groceries'),
      txn('2026-03-01', 1_000_000, 'Employer', 'cat-rta'),
      txn('2026-03-02', 50_000, 'Fresh Market', 'cat-groceries'),
    ]);

    const response = await review({ year: 2026 });

    expect(response.headline).toMatchObject({ spent: -50, savings_rate_pct: null });
    const ids = response.facts.map((f: any) => f.id);
    expect(ids).not.toContain('kept');
    expect(ids).not.toContain('vs_previous_year');
    expect(response.share_card.lines.join(' ')).not.toMatch(/Kept|Spending (down|up)/);
  });

  it('lists as many categories, payees and recurring charges as top asks for', async () => {
    given(['cat-groceries', 'cat-dining', 'cat-shopping', 'cat-rent'].map((id, i) => txn('2026-02-01', -(i + 1) * 100_000, `Payee ${i}`, id)));

    const response = await review({ year: 2026, top: 2 });

    expect(response.top_categories.map((c: any) => c.name)).toEqual(['Rent', 'Shopping']);
    expect(response.top_payees.map((p: any) => p.name)).toEqual(['Payee 3', 'Payee 2']);
    expect(YearInReviewTool.inputSchema.top.safeParse(21).success).toBe(false);
  });

  it('counts every account as on budget, and says so, when the accounts cannot be read', async () => {
    mockApi.accounts.getAccounts.mockRejectedValue(new Error('Too many requests'));
    given([txn('2026-03-31', -500_000, 'Manual Payee', null, { account_id: 'brokerage' })]);

    const response = await review({ year: 2026 });

    expect(response.headline.spent).toBe(500);
    expect(response.caveats).toContain('YNAB did not return the accounts, so tracking accounts could not be left out.');
  });

  it('starts at the first transaction, and reads only those months, when the month list cannot be read', async () => {
    given([txn('2026-04-03', -40_000, 'Fresh Market', 'cat-groceries')]);
    mockApi.months.getPlanMonths.mockRejectedValue(new Error('Too many requests'));

    const response = await review({ year: 2026 });

    expect(mockApi.months.getPlanMonth.mock.calls.map(([, month]) => month)[0]).toBe('2026-04-01');
    expect(mockApi.months.getPlanMonth).toHaveBeenCalledTimes(9);
    expect(response.period).toMatchObject({ since_date: '2026-04-01', months: 9 });
    expect(response.caveats).toContain("YNAB did not return the plan's months, so the review starts at the first transaction it found.");
    expect(response.plan).not.toBeNull();
  });

  it('stops reading months after the first one fails, and keeps what it read', async () => {
    given([txn('2026-01-05', -100_000, 'Fresh Market', 'cat-groceries')]);
    mockApi.months.getPlanMonth.mockRejectedValueOnce(new Error('Too many requests'));

    const response = await review({ year: 2026 });

    // January fails; February to April were already on their way; the other eight are never asked for.
    expect(mockApi.months.getPlanMonth).toHaveBeenCalledTimes(4);
    expect(response.plan).toBeNull();
    // The months that were read still give category groups.
    expect(response.top_categories[0].group).toBe('Everyday');
  });

  it('refuses a year the plan has no months in, and a year not started', async () => {
    given([], '2026-04-01');
    expect(await review({ year: 2025 })).toEqual({ success: false, error: 'The plan has no months in 2025: its first month is 2026-04.' });
    expect(await review({ year: 2027 })).toEqual({ success: false, error: '2027 has not started yet.' });
    expect(YearInReviewTool.inputSchema.year.safeParse(1999).success).toBe(false);
    expect(YearInReviewTool.inputSchema.year.safeParse(2026.5).success).toBe(false);
  });

  describe('plan against actual, from the month-end figures', () => {
    beforeEach(() => {
      // Each month: Groceries 200 and Dining 50 assigned, Vacation 100 saved and never spent.
      // Groceries runs over in March; Dining in March, June and December; the hidden
      // Old Hobby in February. Credit card payment, internal, deleted and empty categories
      // are in every month and must not count.
      monthCategories = (month) => {
        const m = Number(month.slice(5, 7));
        const groceries = m === 3 ? -250_000 : -200_000;
        const dining = m === 3 || m === 6 ? -80_000 : m === 12 ? -90_000 : -50_000;
        return [
          { id: 'cat-rta', activity: 3_000_000, balance: 0 },
          { id: 'cat-uncat' },
          { id: 'cat-ccp', budgeted: 300_000, activity: -300_000 },
          { id: 'cat-gone', budgeted: 500_000, deleted: true },
          { id: 'cat-empty' },
          { id: 'cat-groceries', budgeted: 200_000, activity: groceries, balance: 200_000 + groceries },
          { id: 'cat-dining', budgeted: 50_000, activity: dining, balance: 50_000 + dining },
          { id: 'cat-vacation', budgeted: 100_000, balance: 100_000 * m },
          { id: 'cat-hobby', hidden: true, activity: m === 2 ? -60_000 : 0, balance: m === 2 ? -60_000 : 0 },
        ];
      };
    });

    it('sums assigned and spent, finds overspending and untouched money', async () => {
      const response = await review({ year: 2026 });

      // Assigned 350 a month. Spent: Groceries 2450, Dining 700, Old Hobby 60.
      expect(response.plan).toEqual({
        assigned: 4200,
        spent: 3210,
        variance: 990,
        // February (Old Hobby), March (Groceries, Dining) and June (Dining); December is still running.
        months_with_overspending: 3,
        complete_months: 11,
        best_month_against_plan: { month: '2026-01', assigned: 350, spent: 250, variance: 100 },
        worst_month_against_plan: { month: '2026-03', assigned: 350, spent: 330, variance: 20 },
        most_often_overspent: [
          { name: 'Dining Out', group: 'Everyday', months: 2 },
          { name: 'Groceries', group: 'Everyday', months: 1 },
          { name: 'Old Hobby', group: 'Everyday', months: 1 },
        ],
        untouched: [{ name: 'Vacation', group: 'Savings', assigned: 1200, balance: 1200 }],
      });
      expect(response.months[2]).toMatchObject({ month: '2026-03', assigned: 350, overspent_categories: 2 });
      const texts = response.facts.map((f: any) => f.text);
      expect(texts).toContain('Dining Out ended 2 of 11 months overspent, more than any other category.');
      expect(texts).toContain('Money you set aside and never touched: Vacation ($1,200).');
    });

    it('never calls a category untouched when a purchase and its refund cancel out in one month', async () => {
      // Vacation's month-end activity stays zero all year, but a booking was made and refunded in May.
      given([
        txn('2026-05-03', -400_000, 'Seaside Inn', 'cat-vacation'),
        txn('2026-05-20', 400_000, 'Seaside Inn', 'cat-vacation'),
      ]);

      const response = await review({ year: 2026 });

      expect(response.plan.untouched).toEqual([]);
      const texts = response.facts.map((f: any) => f.text);
      expect(texts.join(' ')).not.toContain('never touched');
    });

    it('leaves the plan out, and says so, when a month cannot be read', async () => {
      given([txn('2026-01-05', -100_000, 'Fresh Market', 'cat-groceries')]);
      mockApi.months.getPlanMonth.mockRejectedValueOnce(new Error('Too many requests'));

      const response = await review({ year: 2026 });

      expect(response.plan).toBeNull();
      expect(response.caveats).toContain("YNAB did not return every month's categories, so the plan figures (assigned against spent) are left out.");
      expect(response.headline.spent).toBe(100);
    });
  });

  it('finds recurring charges, the ones that stopped, and the biggest one-off purchase', async () => {
    const monthly = (from: string, count: number, day: number, amount: number, payee: string, categoryId: string) =>
      Array.from({ length: count }, (_, i) => {
        const date = new Date(`${from}T00:00:00Z`);
        date.setUTCMonth(date.getUTCMonth() + i, day);
        return txn(date.toISOString().slice(0, 10), amount, payee, categoryId, { account_id: 'visa' });
      });
    given([
      ...monthly('2026-01-01', 12, 1, -1_650_000, 'Maple Street Apartments', 'cat-rent'),
      ...monthly('2025-10-01', 15, 9, -15_490, 'StreamBox', 'cat-streaming'),
      ...monthly('2025-11-01', 7, 5, -4_990, 'PuzzleDaily', 'cat-streaming'),
      // A mortgage paid by a categorized transfer to a tracking account recurs too.
      ...monthly('2026-01-01', 12, 15, -1_300_000, 'Transfer : Mortgage', 'cat-mortgage').map((t) => ({ ...t, account_id: 'checking', transfer_account_id: 'mortgage' })),
      txn('2026-07-04', -1_200_000, 'Laptop Store', 'cat-shopping'),
    ]);

    const response = await review({ year: 2026 });

    expect(response.recurring).toMatchObject({
      count: 4,
      // Rent 19800 + mortgage 11 x 1300 (December's is after today) + StreamBox 12 x 15.49 + PuzzleDaily 5 x 4.99.
      paid: 34310.83,
      stopped: [{ payee: 'PuzzleDaily', last_date: '2026-05-05' }],
    });
    expect(response.recurring.top[0]).toMatchObject({ payee: 'Maple Street Apartments', cadence: 'monthly', charges: 12, paid: 19800, stopped: false });
    // Rent and the mortgage are bigger, but they recur.
    expect(response.headline.biggest_one_off).toEqual({ payee: 'Laptop Store', category: 'Shopping', amount: 1200, date: '2026-07-04' });
    const texts = response.facts.map((f: any) => f.text);
    expect(texts).toContain('Charges that stopped: PuzzleDaily (last charged May 5).');
    expect(texts).toContain('Your biggest one-off purchase was $1,200 at Laptop Store on Jul 4 (Shopping).');
    expect(response.share_card.lines).toContain('4 recurring charges found, 1 stopped');
    expect(response.top_payees.find((p: any) => p.name === 'Transfer : Mortgage').recurring).toBe(true);
  });

  it('keeps a one-time purchase from a payee that also bills monthly', async () => {
    const monthly = Array.from({ length: 12 }, (_, i) =>
      txn(`2026-${String(i + 1).padStart(2, '0')}-08`, -10_000, 'Gadget Hub', 'cat-streaming'));
    given([
      ...monthly,
      txn('2026-06-14', -1_000_000, 'Gadget Hub', 'cat-shopping'),
      txn('2026-07-04', -300_000, 'Laptop Store', 'cat-shopping'),
    ]);

    const response = await review({ year: 2026 });

    // The monthly 10 still recurs; the 1,000 at the same payee is not part of that series.
    expect(response.recurring.top[0]).toMatchObject({ payee: 'Gadget Hub', charges: 12 });
    expect(response.headline.biggest_one_off).toEqual({ payee: 'Gadget Hub', category: 'Shopping', amount: 1000, date: '2026-06-14' });
    const texts = response.facts.map((f: any) => f.text);
    expect(texts).toContain('Your biggest one-off purchase was $1,000 at Gadget Hub on Jun 14 (Shopping).');
  });

  it('counts a split purchase whole when it picks the biggest one-off', async () => {
    given([
      txn('2026-03-10', -1_000_000, 'Big Box', null, { subtransactions: [sub(-600_000, 'cat-shopping'), sub(-400_000, 'cat-groceries')] }),
      txn('2026-07-04', -700_000, 'Laptop Store', 'cat-shopping'),
    ]);

    const response = await review({ year: 2026 });

    // The parts are 600 and 400, each below the 700 laptop; the purchase was 1,000.
    expect(response.headline.biggest_one_off).toEqual({ payee: 'Big Box', category: 'Shopping, Groceries', amount: 1000, date: '2026-03-10' });
    const texts = response.facts.map((f: any) => f.text);
    expect(texts).toContain('Your biggest one-off purchase was $1,000 at Big Box on Mar 10 (Shopping, Groceries).');
  });

  it("names a split's own payee when its parts have different payees", async () => {
    given([
      txn('2026-03-10', -1_000_000, 'Big Box', null, {
        subtransactions: [sub(-600_000, 'cat-shopping', { payee_name: 'Garden Centre' }), sub(-400_000, 'cat-groceries')],
      }),
      txn('2026-07-04', -700_000, 'Laptop Store', 'cat-shopping'),
    ]);

    const response = await review({ year: 2026 });

    // The largest part's payee is Garden Centre, but the purchase was made at Big Box.
    expect(response.headline.biggest_one_off).toEqual({ payee: 'Big Box', category: 'Shopping, Groceries', amount: 1000, date: '2026-03-10' });
    const texts = response.facts.map((f: any) => f.text);
    expect(texts).toContain('Your biggest one-off purchase was $1,000 at Big Box on Mar 10 (Shopping, Groceries).');
  });

  it("names every part's payee for a split with no payee of its own", async () => {
    given([
      txn('2026-03-10', -1_000_000, null, null, {
        subtransactions: [
          sub(-400_000, 'cat-groceries', { payee_name: 'Corner Market' }),
          sub(-600_000, 'cat-shopping', { payee_name: 'Garden Centre' }),
        ],
      }),
      txn('2026-07-04', -700_000, 'Laptop Store', 'cat-shopping'),
    ]);

    const response = await review({ year: 2026 });

    // Largest part first, as with the categories.
    expect(response.headline.biggest_one_off).toEqual({ payee: 'Garden Centre, Corner Market', category: 'Shopping, Groceries', amount: 1000, date: '2026-03-10' });
    const texts = response.facts.map((f: any) => f.text);
    expect(texts).toContain('Your biggest one-off purchase was $1,000 at Garden Centre, Corner Market on Mar 10 (Shopping, Groceries).');
  });

  it("names the one payee of a split with no payee of its own when only one part has a payee", async () => {
    given([
      txn('2026-03-10', -1_000_000, null, null, {
        subtransactions: [sub(-600_000, 'cat-shopping'), sub(-400_000, 'cat-groceries', { payee_name: 'Corner Market' })],
      }),
      txn('2026-07-04', -700_000, 'Laptop Store', 'cat-shopping'),
    ]);

    const response = await review({ year: 2026 });

    expect(response.headline.biggest_one_off).toMatchObject({ payee: 'Corner Market', amount: 1000 });
  });

  it('finds a yearly bill paid in each of the three years it reads', async () => {
    given([
      txn('2024-03-01', -1_500_000, 'Shield Insurance', 'cat-shopping'),
      txn('2025-03-02', -1_500_000, 'Shield Insurance', 'cat-shopping'),
      txn('2026-03-01', -1_500_000, 'Shield Insurance', 'cat-shopping'),
      txn('2026-07-04', -700_000, 'Laptop Store', 'cat-shopping'),
    ], '2024-01-01');

    const response = await review({ year: 2026 });

    expect(response.recurring.top[0]).toMatchObject({ payee: 'Shield Insurance', cadence: 'yearly', charges: 1, paid: 1500 });
    expect(response.headline.biggest_one_off).toMatchObject({ payee: 'Laptop Store', amount: 700 });
  });

  it('never calls a yearly bill a one-off purchase when only two payments are on record', async () => {
    given([
      txn('2025-07-15', -900_000, 'Domain Renewals', 'cat-shopping'),
      txn('2026-07-14', -950_000, 'Domain Renewals', 'cat-shopping'),
      txn('2026-08-20', -700_000, 'Laptop Store', 'cat-shopping'),
    ]);

    const response = await review({ year: 2026 });

    // Two payments make no series, but a similar charge a year apart is a bill, not a one-off.
    expect(response.recurring.count).toBe(0);
    expect(response.headline.biggest_one_off).toMatchObject({ payee: 'Laptop Store', amount: 700 });
  });

  it('never calls a one-off transfer to a mortgage or brokerage account a purchase', async () => {
    given([
      txn('2026-03-02', -5_000_000, 'Transfer : Brokerage', null, { transfer_account_id: 'brokerage' }),
      txn('2026-05-20', -3_000_000, 'Transfer : Mortgage', 'cat-mortgage', { transfer_account_id: 'mortgage' }),
      txn('2026-07-04', -1_200_000, 'Laptop Store', 'cat-shopping'),
    ]);

    const response = await review({ year: 2026 });

    // Both transfers still count as money sent to tracking accounts, just not as the biggest purchase.
    expect(response.headline.sent_to_tracking_accounts).toBe(8000);
    expect(response.headline.biggest_one_off).toEqual({ payee: 'Laptop Store', category: 'Shopping', amount: 1200, date: '2026-07-04' });
    const texts = response.facts.map((f: any) => f.text);
    expect(texts).toContain('Your biggest one-off purchase was $1,200 at Laptop Store on Jul 4 (Shopping).');
    expect(texts.join(' ')).not.toMatch(/purchase was \$[\d,]+ at Transfer/);
  });

  it('counts visits and no-spend days', async () => {
    const coffees = Array.from({ length: 100 }, (_, i) => {
      const date = new Date('2026-01-01T00:00:00Z');
      date.setUTCDate(1 + i * 3);
      return txn(date.toISOString().slice(0, 10), -5_500, 'Corner Coffee', 'cat-dining');
    });
    given(coffees);

    const response = await review({ year: 2026 });

    expect(response.headline.most_visited_payee).toEqual({ name: 'Corner Coffee', visits: 100, spent: 550, average_per_visit: 5.5 });
    expect(response.headline.no_spend_days).toBe(246);
    const texts = response.facts.map((f: any) => f.text);
    expect(texts).toContain('You paid Corner Coffee 100 times (about 2 times a week): $550 in all, $5.50 a visit.');
    expect(texts).toContain('246 of 346 days had no spending at all.');
  });

  it('keeps amounts and payee names out of the share card', async () => {
    given([
      txn('2026-01-15', 3_000_000, 'Employer', 'cat-rta'),
      // Five visits to one payee, which might be a person or a clinic.
      ...['2026-01-16', '2026-01-18', '2026-01-20', '2026-01-22', '2026-01-24'].map((date) => txn(date, -200_000, 'Jane Doe LCSW', 'cat-groceries')),
      txn('2026-01-17', -500_000, 'Maple Street Apartments', 'cat-rent'),
    ]);

    const { share_card, facts, headline } = await review({ year: 2026 });

    expect(share_card.lines).toEqual([
      'My 2026 budget year so far',
      'Kept 50% of what came in',
      'Biggest spending: Groceries 67% · Rent 33%',
      '5 visits to my most-visited place',
      // 346 days, six with spending.
      '340 no-spend days',
      'Age of money: 20 → 31 days',
    ]);
    const card = share_card.lines.join(' ');
    expect(card).not.toMatch(/\$|1,500|3,000|1,000/);
    expect(card).not.toMatch(/Jane|LCSW|Maple|Employer/);
    // Category names do go on the card, so it comes with a line to check them.
    expect(share_card.check_before_sharing).toBe('Check the category names before you post this: some people put amounts or private words in them.');
    // The payee stays in the private parts of the reply.
    expect(headline.most_visited_payee.name).toBe('Jane Doe LCSW');
    expect(facts.find((f: any) => f.id === 'most_visited').text).toMatch(/^You paid Jane Doe LCSW 5 times/);
  });

  it('works in a plan with three decimal places, and formats any currency', async () => {
    mockApi.plans.getPlanSettingsById.mockResolvedValue({
      data: { settings: { currency_format: { ...USD, iso_code: 'KWD', decimal_digits: 3, currency_symbol: 'KD' } } },
    });
    given([txn('2026-02-01', 1_000_500, 'Employer', 'cat-rta'), txn('2026-02-02', -12_345, 'Souq', 'cat-groceries')]);

    const response = await review({ year: 2026 });

    expect(response.currency).toMatchObject({ iso_code: 'KWD', symbol: 'KD', decimal_digits: 3 });
    expect(response.headline).toMatchObject({ income: 1000.5, spent: 12.345, saved: 988.155 });

    const euro = moneyFormatter({ decimal_digits: 2, decimal_separator: ',', group_separator: '.', currency_symbol: '€', symbol_first: false, display_symbol: true });
    expect(euro(1_234_560)).toBe('1.235€');
    expect(euro(12_340)).toBe('12,34€');
    expect(euro(-12_340)).toBe('-12,34€');
    const yen = moneyFormatter({ decimal_digits: 0, decimal_separator: '.', group_separator: ',', currency_symbol: '¥', symbol_first: true, display_symbol: true });
    expect(yen(1_500_000)).toBe('¥1,500');
    expect(yen(50_000)).toBe('¥50');
    expect(moneyFormatter({ ...USD, display_symbol: false })(5_500)).toBe('5.50');
  });

  it('falls back to two decimals, and says so, without the currency format', async () => {
    mockApi.plans.getPlanSettingsById.mockRejectedValue(new Error('Too many requests'));
    given([txn('2026-02-02', -12_345, 'Shop', 'cat-groceries')]);

    const response = await review({ year: 2026 });

    expect(response.headline.spent).toBe(12.35);
    expect(response.currency).toMatchObject({ iso_code: null, decimal_digits: 2 });
    expect(response.caveats).toContain("YNAB did not return the plan's currency format, so amounts assume 2 decimal places and carry no symbol.");
  });

  it('reports an empty year without inventing facts', async () => {
    const response = await review({ year: 2026 });

    expect(response.headline).toMatchObject({ income: 0, spent: 0, saved: 0, savings_rate_pct: null, no_spend_days: null, most_visited_payee: null, biggest_one_off: null });
    expect(response.top_categories).toEqual([]);
    expect(response.facts.map((f: any) => f.id)).toEqual(['age_of_money']);
    expect(response.caveats).toContain('There are no transactions in 2026 to review.');
  });

  it('returns an error when the transactions cannot be read', async () => {
    mockApi.transactions.getTransactions.mockRejectedValue(new Error('Unauthorized'));

    expect(await review({ year: 2026 })).toEqual({ success: false, error: 'Unauthorized' });
  });
});

describe('flattenTransactions', () => {
  it('keeps signs, flattens splits and treats a split with every part deleted as a plain transaction', () => {
    const lines = flattenTransactions([
      txn('2026-01-01', -40_000, 'Shop', null, {
        subtransactions: [sub(-30_000, 'cat-groceries', { payee_name: 'Deli' }), sub(-10_000, null, { transfer_account_id: 'visa' })],
      }),
      txn('2026-01-02', -15_000, 'Shop', 'cat-dining', { subtransactions: [sub(-15_000, 'cat-groceries', { deleted: true })] }),
      txn('2026-01-03', 5_000, null, 'cat-groceries'),
      txn('2026-02-01', -1_000, 'Later', 'cat-groceries'),
    ] as any, '2026-01-31');

    expect(lines.map((l) => [l.amountMilliunits, l.categoryName, l.payeeName, l.hasPayee, l.transferAccountId])).toEqual([
      [-30_000, 'Groceries', 'Deli', true, null],
      [-10_000, 'Uncategorized', 'Shop', true, 'visa'],
      [-15_000, 'Dining Out', 'Shop', true, null],
      [5_000, 'Groceries', 'Unknown payee', false, null],
    ]);
  });
});
