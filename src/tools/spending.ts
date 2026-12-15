import * as ynab from "ynab";
import { toDollars } from "./money.js";

/**
 * Shared plumbing for the spending reports. The awkward parts of turning YNAB
 * transactions into "where did the money go" totals live here: split
 * transactions have to be counted through their subtransactions, and transfers
 * between your own accounts are movement rather than spending.
 */

/** One outflow, already flattened out of any split it belonged to. */
export interface SpendingEntry {
  date: string;
  /** Positive number of currency units spent. */
  amount: number;
  amountMilliunits: number;
  categoryId: string | null;
  categoryName: string;
  payeeName: string;
  /** False when neither the outflow nor its split has a payee, so `payeeName` is a placeholder. */
  hasPayee: boolean;
  accountId: string;
}

export const UNCATEGORIZED = "Uncategorized";
const UNKNOWN_PAYEE = "Unknown payee";

/**
 * YNAB's built-in payees for its own balance entries and corrections, which the
 * API exposes only by name. Their transactions are neither spending nor income.
 */
export const BALANCE_ADJUSTMENT_PAYEE_NAMES: ReadonlySet<string> = new Set([
  "Starting Balance",
  "Manual Balance Adjustment",
  "Reconciliation Balance Adjustment",
]);

/**
 * One line of a transaction: the transaction itself, or one part of a split.
 * Amounts keep YNAB's sign: outflows are negative, inflows positive.
 */
export interface TransactionLine {
  transactionId: string;
  date: string;
  amountMilliunits: number;
  categoryId: string | null;
  /** The category's name, or "Uncategorized" when it has none. */
  categoryName: string;
  /** The line's payee, falling back to the split's own payee, then to a placeholder. */
  payeeName: string;
  /** False when neither the line nor its split has a payee, so `payeeName` is a placeholder. */
  hasPayee: boolean;
  /** The payee of the whole transaction, for YNAB's built-in payees such as "Starting Balance". */
  transactionPayeeName: string | null;
  accountId: string;
  /** Set when the line moves money to or from another of your accounts. */
  transferAccountId: string | null;
}

/**
 * Flattens transactions into lines up to untilDate, dropping deleted rows and
 * deleted split parts. A split's own amount duplicates its parts, so only the
 * parts are kept; a split whose parts are all deleted counts as a plain transaction.
 */
export function flattenTransactions(transactions: ynab.TransactionDetail[], untilDate?: string): TransactionLine[] {
  const lines: TransactionLine[] = [];

  for (const transaction of transactions) {
    if (transaction.deleted) continue;
    if (untilDate && transaction.date > untilDate) continue;

    const payeeName = transaction.payee_name || UNKNOWN_PAYEE;
    const common = {
      transactionId: transaction.id,
      date: transaction.date,
      transactionPayeeName: transaction.payee_name ?? null,
      accountId: transaction.account_id,
    };
    const subtransactions = (transaction.subtransactions ?? []).filter((sub) => !sub.deleted);

    if (subtransactions.length > 0) {
      for (const sub of subtransactions) {
        lines.push({
          ...common,
          amountMilliunits: sub.amount,
          categoryId: sub.category_id ?? null,
          categoryName: sub.category_name || UNCATEGORIZED,
          payeeName: sub.payee_name || payeeName,
          hasPayee: Boolean(sub.payee_name || transaction.payee_name),
          transferAccountId: sub.transfer_account_id ?? null,
        });
      }
      continue;
    }

    lines.push({
      ...common,
      amountMilliunits: transaction.amount,
      categoryId: transaction.category_id ?? null,
      categoryName: transaction.category_name || UNCATEGORIZED,
      payeeName,
      hasPayee: Boolean(transaction.payee_name),
      transferAccountId: transaction.transfer_account_id ?? null,
    });
  }

  return lines;
}

/**
 * Flattens transactions into individual outflows within [sinceDate, untilDate],
 * dropping deleted rows, transfers, starting balances and balance adjustments,
 * and anything that is money coming in.
 */
export function collectSpending(
  transactions: ynab.TransactionDetail[],
  untilDate?: string,
  decimalDigits?: number
): SpendingEntry[] {
  return flattenTransactions(transactions, untilDate)
    .filter((line) =>
      !line.transferAccountId &&
      line.amountMilliunits < 0 &&
      !(line.transactionPayeeName !== null && BALANCE_ADJUSTMENT_PAYEE_NAMES.has(line.transactionPayeeName))
    )
    .map((line) => ({
      date: line.date,
      amount: toDollars(-line.amountMilliunits, decimalDigits),
      amountMilliunits: -line.amountMilliunits,
      categoryId: line.categoryId,
      categoryName: line.categoryName,
      payeeName: line.payeeName,
      hasPayee: line.hasPayee,
      accountId: line.accountId,
    }));
}

export interface SpendingGroup {
  name: string;
  total: number;
  transaction_count: number;
  average: number;
  share_of_total: number;
  // Only with a monthly breakdown:
  /** Mean over the full months in the range; null when there are none. */
  average_monthly?: number | null;
  /** Last full month against the mean of the earlier full months, in percent; null without a nonzero mean. */
  change_pct?: number | null;
  /** Spend per month, aligned with the window's `months`. */
  monthly_totals?: number[];
}

/**
 * Totals entries by some key, largest spend first. Given a monthly window,
 * each group also carries a month-by-month series over that window.
 */
export function groupSpending(
  entries: SpendingEntry[],
  keyOf: (entry: SpendingEntry) => string,
  decimalDigits?: number,
  window?: MonthlyWindow
): SpendingGroup[] {
  const totals = new Map<string, { totalMilliunits: number; count: number; byMonth: Map<string, number> }>();

  for (const entry of entries) {
    const key = keyOf(entry);
    const running = totals.get(key) ?? { totalMilliunits: 0, count: 0, byMonth: new Map() };
    running.totalMilliunits += entry.amountMilliunits;
    running.count += 1;
    if (window) {
      const month = monthOf(entry.date);
      running.byMonth.set(month, (running.byMonth.get(month) ?? 0) + entry.amountMilliunits);
    }
    totals.set(key, running);
  }

  const grandTotalMilliunits = entries.reduce((sum, entry) => sum + entry.amountMilliunits, 0);

  return [...totals.entries()]
    .sort(([, a], [, b]) => b.totalMilliunits - a.totalMilliunits)
    .map(([name, { totalMilliunits, count, byMonth }]) => ({
      name,
      total: toDollars(totalMilliunits, decimalDigits),
      transaction_count: count,
      average: toDollars(totalMilliunits / count, decimalDigits),
      share_of_total: grandTotalMilliunits > 0 ? round2((totalMilliunits / grandTotalMilliunits) * 100) : 0,
      ...(window ? monthlyBreakdown(byMonth, window, decimalDigits) : {}),
    }));
}

/** At most this many calendar months in a monthly breakdown. */
export const MAX_MONTHS = 24;
const DEFAULT_MONTHS = 6;

/** The calendar months a monthly breakdown covers. */
export interface MonthlyWindow {
  sinceDate: string;
  untilDate: string;
  /** Every month the range touches, oldest first. */
  months: string[];
  /**
   * Months wholly inside the range and already over. The first month is
   * partial when the range starts after its first day; the current month, and
   * any later one, has not ended yet.
   */
  fullMonths: string[];
}

/**
 * Resolves the range of a monthly breakdown: sinceDate when given (as with
 * ynab_cash_flow, it overrides the months count), otherwise the `months`
 * calendar months ending with the month of untilDate. untilDate defaults to
 * today, so the series has a last month to end on.
 */
export function monthlyWindow(input: { sinceDate?: string; untilDate?: string; months?: number }): MonthlyWindow {
  const untilDate = input.untilDate || daysAgo(0);
  const sinceDate = input.sinceDate || addMonths(monthOf(untilDate), 1 - (input.months ?? DEFAULT_MONTHS));
  if (sinceDate > untilDate) {
    throw new Error(`sinceDate ${sinceDate} is after untilDate ${untilDate}.`);
  }

  const months: string[] = [];
  for (let month = monthOf(sinceDate); month <= untilDate; month = addMonths(month, 1)) {
    months.push(month);
  }
  if (months.length > MAX_MONTHS) {
    throw new Error(`A monthly breakdown covers at most ${MAX_MONTHS} months; ${sinceDate} to ${untilDate} spans ${months.length}.`);
  }

  // A month is over once its last day is in the range and has passed: today is
  // still running, even when it is the month's last day.
  const today = daysAgo(0);
  const fullMonths = months.filter((month) => month >= sinceDate && lastDayOf(month) <= untilDate && lastDayOf(month) < today);
  return { sinceDate, untilDate, months, fullMonths };
}

/** Top-level fields describing a monthly window in a report. */
export function describeWindow(window: MonthlyWindow) {
  const { months, fullMonths } = window;
  const lastFullMonth = fullMonths.length > 0 ? fullMonths[fullMonths.length - 1] : null;
  const earlierCount = fullMonths.length - 1;
  return {
    months,
    full_month_count: fullMonths.length,
    last_full_month: lastFullMonth,
    change_compares: !lastFullMonth
      ? "no full month in range"
      : earlierCount === 0
        ? "no earlier full month to compare with"
        : `${lastFullMonth} against the mean of ${earlierCount} earlier full month(s)`,
  };
}

function monthlyBreakdown(byMonth: Map<string, number>, window: MonthlyWindow, decimalDigits?: number) {
  const totalIn = (month: string) => byMonth.get(month) ?? 0;
  const mean = (months: string[]) => months.reduce((sum, month) => sum + totalIn(month), 0) / months.length;

  const { fullMonths } = window;
  const earlier = fullMonths.slice(0, -1);
  const earlierMean = earlier.length > 0 ? mean(earlier) : 0;
  const last = fullMonths[fullMonths.length - 1];

  return {
    average_monthly: fullMonths.length > 0 ? toDollars(mean(fullMonths), decimalDigits) : null,
    change_pct: earlierMean > 0 ? round2(((totalIn(last) - earlierMean) / earlierMean) * 100) : null,
    monthly_totals: window.months.map((month) => toDollars(totalIn(month), decimalDigits)),
  };
}

/** Returns an ISO date `days` before today, for defaulting report windows. */
export function daysAgo(days: number): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
}

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** First day of the month containing `date`. */
function monthOf(date: string): string {
  return `${date.slice(0, 7)}-01`;
}

/** First day of the month `count` months after the month containing `date`. */
function addMonths(date: string, count: number): string {
  const moved = new Date(`${monthOf(date)}T00:00:00Z`);
  moved.setUTCMonth(moved.getUTCMonth() + count);
  return moved.toISOString().slice(0, 10);
}

/** Last day of the month containing `date`. */
function lastDayOf(date: string): string {
  const day = new Date(`${addMonths(date, 1)}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() - 1);
  return day.toISOString().slice(0, 10);
}
