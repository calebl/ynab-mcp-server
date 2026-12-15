import { resolvePlanId } from "./planId.js";
import { z } from "zod";
import * as ynab from "ynab";
import { getErrorMessage } from "./errorUtils.js";
import { getDecimalDigits, toDollars } from "./money.js";
import { mapSubtransactions } from "./splits.js";
import { resolveAccountFilter } from "./accountRefs.js";
import { ALL_HISTORY_SINCE_DATE } from "./dates.js";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const name = "ynab_get_transactions";
export const description = "Gets transactions from a plan, newest first: each row's id, date, amount (in the plan's currency, negative for money going out), memo, cleared and approved state, account, payee, category, flag, transfer and import fields, and split legs; total_available counts every match, beyond limit (default 100). Use it to list, look up or search single transactions; for totals per category or payee use ynab_spending_by_category or ynab_spending_by_payee. Filters: a start and end date, a type (all, uncategorized or unapproved), and at most one of account, category or payee (the account by name, e.g. \"checking\", or by id): they cannot be combined, and if several are given only the first in that order is applied. month (a plan month) cannot be combined with any of them. Pass transactionId to get just that one transaction: it overrides every other filter, which are all ignored, and a missing or deleted transaction is an error. To search, add payee or memo text, an amount range or a direction. Any search option (or untilDate) adds inflow, outflow and net totals over every match; the totals include transfers between accounts, such as credit card payments. totalsOnly returns just the totals (e.g. categoryId with a year's dates and totalsOnly). Without categoryId or payeeId, split transactions are matched leg by leg and the totals count only the matching legs. With categoryId or payeeId, rows are matched as YNAB returns them, so a split's parent row in the payee listing counts at its full amount.";
export const inputSchema = {
  planId: z.string().optional().describe("The plan ID (optional, defaults to YNAB_PLAN_ID; budgetId is a deprecated alias)"),
  budgetId: z.string().optional().describe("Deprecated alias of planId (still accepted)"),
  sinceDate: isoDate.optional().describe("Only return transactions on or after this date (ISO format: 2024-01-01). Without it, the plan's whole history is searched."),
  untilDate: isoDate.optional().describe("Only return transactions on or before this date (ISO format: 2024-12-31)"),
  month: z.string().regex(/^(current|\d{4}-\d{2}-01)$/).optional().describe("Only return transactions in this plan month: the first day of the month (e.g. 2024-03-01) or 'current'. Cannot be combined with accountId, categoryId or payeeId; can be combined with sinceDate/untilDate."),
  type: z.enum(["all", "uncategorized", "unapproved"]).optional().describe("Filter by transaction type. Defaults to 'all'."),
  accountId: z.string().optional().describe("Filter to only transactions in this account: its name (e.g. \"checking\", matched loosely like the write tools' accountName) or its id. An id always wins; a name that matches two accounts equally is an error naming them, and an unknown name is an error listing the accounts."),
  categoryId: z.string().optional().describe("Filter to only transactions in this category"),
  payeeId: z.string().optional().describe("Filter to only transactions with this payee"),
  transactionId: z.string().optional().describe("Return only this transaction. Overrides every other filter (accountId, categoryId, payeeId, month, sinceDate, untilDate, type, search options, limit), which are ignored."),
  payeeContains: z.string().min(1).optional().describe("Only transactions whose payee name contains this text (case-insensitive)"),
  memoContains: z.string().min(1).optional().describe("Only transactions whose memo contains this text (case-insensitive)"),
  minAmount: z.number().nonnegative().optional().describe("Smallest amount to include, ignoring sign, in currency units (e.g. 25.50)"),
  maxAmount: z.number().nonnegative().optional().describe("Largest amount to include, ignoring sign, in currency units"),
  direction: z.enum(["outflow", "inflow", "any"]).optional().describe("Only money going out, coming in, or both. Defaults to 'any'."),
  totalsOnly: z.boolean().optional().describe("Return only the totals, without transaction rows (default: false)"),
  limit: z.number().int().positive().max(1000).optional().describe("Maximum number of transactions to return, newest first (default: 100). Totals always cover every match."),
};

interface GetTransactionsInput {
  planId?: string;
  budgetId?: string;
  sinceDate?: string;
  untilDate?: string;
  month?: string;
  transactionId?: string;
  type?: "all" | "uncategorized" | "unapproved";
  accountId?: string;
  categoryId?: string;
  payeeId?: string;
  payeeContains?: string;
  memoContains?: string;
  minAmount?: number;
  maxAmount?: number;
  direction?: "outflow" | "inflow" | "any";
  totalsOnly?: boolean;
  limit?: number;
}


function mapTransactionType(type?: string): ynab.GetTransactionsTypeEnum | undefined {
  switch (type) {
    case "uncategorized":
      return ynab.GetTransactionsTypeEnum.Uncategorized;
    case "unapproved":
      return ynab.GetTransactionsTypeEnum.Unapproved;
    default:
      return undefined;
  }
}

interface TransactionData {
  id: string;
  date: string;
  amount: number;
  memo?: string | null;
  approved: boolean;
  cleared: string;
  account_id: string;
  payee_id?: string | null;
  category_id?: string | null;
  account_name?: string | null;
  payee_name?: string | null;
  category_name?: string | null;
  flag_color?: string | null;
  transfer_account_id?: string | null;
  transfer_transaction_id?: string | null;
  matched_transaction_id?: string | null;
  import_id?: string | null;
  import_payee_name?: string | null;
  import_payee_name_original?: string | null;
  subtransactions?: ynab.SubTransaction[];
  /** Set on the hybrid rows that the category and payee listings return. */
  type?: string;
  parent_transaction_id?: string | null;
  deleted: boolean;
}

/** The part of a transaction the search filters look at: a whole transaction, or one leg of a split. */
interface Leg {
  amount: number;
  payee_name?: string | null;
  memo?: string | null;
}

interface SearchFilters {
  untilDate?: string;
  payeeContains?: string;
  memoContains?: string;
  minAmount?: number;
  maxAmount?: number;
  direction: "outflow" | "inflow" | "any";
}

/** True when any search option is given, which adds the totals block. An explicit default (direction "any", totalsOnly false) is not one. */
function isSearch(input: GetTransactionsInput): boolean {
  return input.untilDate !== undefined
    || input.payeeContains !== undefined
    || input.memoContains !== undefined
    || input.minAmount !== undefined
    || input.maxAmount !== undefined
    || (input.direction !== undefined && input.direction !== "any")
    || input.totalsOnly === true;
}

function contains(text: string | null | undefined, needle: string | undefined): boolean {
  return needle === undefined || (text ?? "").toLowerCase().includes(needle.toLowerCase());
}

function legMatches(leg: Leg, filters: SearchFilters): boolean {
  // Milliunits divided by 1000 is the double nearest the exact amount, so comparing it with the
  // bound as given neither widens nor narrows the range, whatever precision the bound has.
  const size = Math.abs(leg.amount) / 1000;
  if (filters.direction === "outflow" && leg.amount >= 0) return false;
  if (filters.direction === "inflow" && leg.amount <= 0) return false;
  if (filters.minAmount !== undefined && size < filters.minAmount) return false;
  if (filters.maxAmount !== undefined && size > filters.maxAmount) return false;
  return contains(leg.payee_name, filters.payeeContains) && contains(leg.memo, filters.memoContains);
}

/**
 * The amounts, in milliunits, of the legs of one transaction that match.
 *
 * A split's own amount duplicates its children, so a split is matched through
 * its children, each taking the parent's payee and memo when it has none of
 * its own. The category and payee listings return rows without children: a
 * split's parent row (payee listing) is matched at its full amount, and a leg
 * listed as its own row (type "subtransaction") is matched on its own fields
 * only, without the parent's payee or memo.
 */
function matchingLegAmounts(txn: TransactionData, filters: SearchFilters): number[] {
  if (filters.untilDate && txn.date > filters.untilDate) return [];
  const subtransactions = (txn.subtransactions ?? []).filter((sub) => !sub.deleted);
  const legs: Leg[] = subtransactions.length === 0
    ? [txn]
    : subtransactions.map((sub) => ({
      amount: sub.amount,
      payee_name: sub.payee_name || txn.payee_name,
      memo: sub.memo || txn.memo,
    }));
  return legs.filter((leg) => legMatches(leg, filters)).map((leg) => leg.amount);
}

function mapTransaction(txn: TransactionData, decimalDigits: number) {
  return {
    id: txn.id,
    date: txn.date,
    amount: toDollars(txn.amount, decimalDigits),
    memo: txn.memo,
    approved: txn.approved,
    cleared: txn.cleared,
    account_id: txn.account_id,
    account_name: txn.account_name,
    payee_id: txn.payee_id,
    payee_name: txn.payee_name,
    category_id: txn.category_id,
    category_name: txn.category_name,
    flag_color: txn.flag_color,
    transfer_account_id: txn.transfer_account_id,
    transfer_transaction_id: txn.transfer_transaction_id,
    matched_transaction_id: txn.matched_transaction_id,
    import_id: txn.import_id,
    // The payee as imported: YNAB's cleaned-up name and the bank's raw text.
    import_payee_name: txn.import_payee_name,
    import_payee_name_original: txn.import_payee_name_original,
    // A split leg listed as its own row; the id ties it back to the whole transaction.
    ...(txn.type === "subtransaction" ? { parent_transaction_id: txn.parent_transaction_id } : {}),
    // Present only on splits, whose parent row is categorised "Split".
    subtransactions: mapSubtransactions(txn.subtransactions, decimalDigits),
  };
}

export async function execute(input: GetTransactionsInput, api: ynab.API) {
  try {
    const budgetId = resolvePlanId(input);
    if (input.transactionId) {
      const [response, decimalDigits] = await Promise.all([
        api.transactions.getTransactionById(budgetId, input.transactionId).catch((error: unknown) => {
          // YNAB answers an unknown id with a bare 404; name the id the caller asked for.
          if ((error as { error?: { id?: string } })?.error?.id === "404") {
            throw new Error(`Transaction not found: ${input.transactionId}`);
          }
          throw error;
        }),
        getDecimalDigits(api, budgetId),
      ]);
      const txn = response.data.transaction;
      if (!txn || txn.deleted) throw new Error(`Transaction not found: ${input.transactionId}`);
      const row = mapTransaction(txn, decimalDigits);
      return {
        content: [{
          type: "text" as const,
          text: JSON.stringify({ transactions: [row], transaction_count: 1, total_available: 1 }, null, 2),
        }],
      };
    }
    const limit = input.limit || 100;
    if (input.minAmount !== undefined && input.maxAmount !== undefined && input.minAmount > input.maxAmount) {
      throw new Error("minAmount is larger than maxAmount");
    }
    if (input.sinceDate && input.untilDate && input.sinceDate > input.untilDate) {
      throw new Error("sinceDate is after untilDate");
    }

    const decimalDigitsLookup = getDecimalDigits(api, budgetId);
    let rawTransactions: TransactionData[];
    // Set when accountId was a name, to show which account it was taken to mean.
    let accountMatch: { input: string; account: string } | undefined;

    if (input.month !== undefined && (input.accountId || input.categoryId || input.payeeId)) {
      throw new Error("month cannot be combined with accountId, categoryId, or payeeId");
    }

    // YNAB's spec says a missing since_date means one year ago on the plan, account,
    // category and payee lists, which would cut off older searches and totals, so a
    // call without sinceDate asks for all history (on the month list too, to be safe).
    const sinceDate = input.sinceDate ?? ALL_HISTORY_SINCE_DATE;

    // Use the appropriate API method based on filters
    if (input.month) {
      const response = await api.transactions.getTransactionsByMonth(
        budgetId,
        input.month,
        sinceDate,
        input.untilDate,
        mapTransactionType(input.type) as ynab.GetTransactionsByMonthTypeEnum
      );
      rawTransactions = response.data.transactions;
    } else if (input.accountId) {
      const account = await resolveAccountFilter(input.accountId, budgetId, api);
      if (account.matchedName) accountMatch = { input: input.accountId, account: account.matchedName };
      const response = await api.transactions.getTransactionsByAccount(
        budgetId,
        account.id,
        sinceDate,
        input.untilDate,
        mapTransactionType(input.type) as ynab.GetTransactionsByAccountTypeEnum
      );
      rawTransactions = response.data.transactions;
    } else if (input.categoryId) {
      const response = await api.transactions.getTransactionsByCategory(
        budgetId,
        input.categoryId,
        sinceDate,
        input.untilDate,
        mapTransactionType(input.type) as ynab.GetTransactionsByCategoryTypeEnum
      );
      rawTransactions = response.data.transactions;
    } else if (input.payeeId) {
      const response = await api.transactions.getTransactionsByPayee(
        budgetId,
        input.payeeId,
        sinceDate,
        input.untilDate,
        mapTransactionType(input.type) as ynab.GetTransactionsByPayeeTypeEnum
      );
      rawTransactions = response.data.transactions;
    } else {
      const response = await api.transactions.getTransactions(
        budgetId,
        sinceDate,
        input.untilDate,
        mapTransactionType(input.type)
      );
      rawTransactions = response.data.transactions;
    }

    const decimalDigits = await decimalDigitsLookup;

    let matches = rawTransactions.filter((txn) => !txn.deleted);
    let totals: { count: number; inflow: number; outflow: number; net: number } | undefined;

    if (isSearch(input)) {
      const filters: SearchFilters = {
        // The API applies untilDate too; checking it here keeps the range exact if it does not.
        untilDate: input.untilDate,
        payeeContains: input.payeeContains,
        memoContains: input.memoContains,
        minAmount: input.minAmount,
        maxAmount: input.maxAmount,
        direction: input.direction ?? "any",
      };
      const matched = matches
        .map((txn) => ({ txn, amounts: matchingLegAmounts(txn, filters) }))
        .filter(({ amounts }) => amounts.length > 0);
      // The payee listing returns a split's parent row and also, as rows of their own, any of
      // its legs that carry a payee. The parent's amount already includes those legs.
      const matchedIds = new Set(matched.map(({ txn }) => txn.id));
      const counted = matched.filter(({ txn }) =>
        !(txn.type === "subtransaction" && txn.parent_transaction_id && matchedIds.has(txn.parent_transaction_id))
      );
      let inflow = 0;
      let outflow = 0;
      for (const { amounts } of counted) {
        for (const amount of amounts) {
          if (amount > 0) inflow += amount;
          else outflow -= amount;
        }
      }
      matches = counted.map(({ txn }) => txn);
      totals = {
        count: matches.length,
        inflow: toDollars(inflow, decimalDigits),
        outflow: toDollars(outflow, decimalDigits),
        net: toDollars(inflow - outflow, decimalDigits),
      };
    }

    if (input.totalsOnly) {
      return {
        content: [{
          type: "text" as const,
          text: JSON.stringify({ ...(accountMatch ? { account_match: accountMatch } : {}), totals }, null, 2),
        }],
      };
    }

    // Newest first, so the limit keeps the most recent rows. The sort is stable,
    // so rows on the same date keep the order YNAB returned them in.
    const transactions = [...matches]
      .sort((a, b) => (a.date === b.date ? 0 : a.date < b.date ? 1 : -1))
      .slice(0, limit)
      .map((txn) => mapTransaction(txn, decimalDigits));

    return {
      content: [{
        type: "text" as const,
        text: JSON.stringify({
          ...(accountMatch ? { account_match: accountMatch } : {}),
          transactions,
          transaction_count: transactions.length,
          total_available: matches.length,
          ...(totals ? { totals } : {}),
        }, null, 2),
      }],
    };
  } catch (error) {
    console.error("Error getting transactions:", error);
    return {
      content: [{
        type: "text" as const,
        text: JSON.stringify({
          success: false,
          error: getErrorMessage(error),
        }, null, 2),
      }],
    };
  }
}
