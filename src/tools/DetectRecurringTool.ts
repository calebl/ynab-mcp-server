import { resolvePlanId } from "./planId.js";
import { z } from "zod";
import * as ynab from "ynab";
import { getErrorMessage } from "./errorUtils.js";
import { getDecimalDigits, toDollars } from "./money.js";
import { todayUtc } from "./dates.js";
import { findRecurring, median, mostCommon, payeeKey, thousandths } from "./recurring.js";
import { collectSpending, daysAgo } from "./spending.js";

export const name = "ynab_detect_recurring";
export const description = "Finds recurring outflows (subscriptions, bills, memberships) in transaction history by payee, similar amount and regular spacing, whether or not they are scheduled in YNAB. For the scheduled transactions set up in YNAB, use ynab_list_scheduled_transactions. Gives each one's cadence, typical amount, yearly cost at the latest amount, next expected date, whether it seems to have stopped, and already_scheduled (a scheduled transaction has the same payee name; amounts are not compared). This is a heuristic: check the results before acting on them. Splits are counted through their subtransactions. Transfers are excluded, so loan and mortgage payments (transfers to a loan account) and credit card payments are not reported. Inflows are excluded too, and refunds are not netted against charges. Reads the whole window from YNAB in one request, which is slow for a long sinceDate on a busy plan. Yearly charges need a sinceDate far enough back to show minOccurrences of them.";
export const inputSchema = {
  planId: z.string().optional().describe("The plan ID (optional, defaults to YNAB_PLAN_ID; budgetId is a deprecated alias)"),
  budgetId: z.string().optional().describe("Deprecated alias of planId (still accepted)"),
  sinceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe("Start of the history to scan, inclusive (ISO format: 2025-01-01). Defaults to 365 days ago."),
  minOccurrences: z.number().int().min(2).optional().describe("On how many different dates one payee must charge a similar amount to make a pattern (default: 3)"),
  amountTolerancePct: z.number().min(0).max(100)
    .refine((pct) => Number.isInteger(thousandths(pct)), "At most 3 decimal places")
    .optional()
    .describe("How far above the smallest charge in a group another charge may be and still count, in percent with up to 3 decimal places (default: 10)"),
};

interface DetectRecurringInput {
  planId?: string;
  budgetId?: string;
  sinceDate?: string;
  minOccurrences?: number;
  amountTolerancePct?: number;
}

export async function execute(input: DetectRecurringInput, api: ynab.API) {
  try {
    const budgetId = resolvePlanId(input);
    const sinceDate = input.sinceDate || daysAgo(365);
    const minOccurrences = input.minOccurrences ?? 3;
    const tolerancePct = input.amountTolerancePct ?? 10;

    const [transactionsResponse, scheduledResponse, decimalDigits] = await Promise.all([
      api.transactions.getTransactions(budgetId, sinceDate),
      api.scheduledTransactions.getScheduledTransactions(budgetId),
      getDecimalDigits(api, budgetId),
    ]);

    const scheduledPayees = new Set(scheduledResponse.data.scheduled_transactions
      .filter((scheduled) => !scheduled.deleted && scheduled.payee_name)
      .map((scheduled) => payeeKey(scheduled.payee_name!)));

    const found = findRecurring(
      collectSpending(transactionsResponse.data.transactions, undefined, decimalDigits),
      { minOccurrences, tolerancePct, today: todayUtc() },
    ).map((series) => {
      const { charges, billings } = series;
      const last = billings[billings.length - 1];
      return {
        annualMilliunits: series.annualMilliunits,
        row: {
          payee_name: charges[charges.length - 1].payeeName.trim(),
          category_name: mostCommon(charges.map((charge) => charge.categoryName)),
          cadence: series.cadence.cadence,
          occurrences: billings.length,
          charges: charges.length,
          typical_amount: toDollars(median(billings.map((billing) => billing.amountMilliunits)), decimalDigits),
          latest_amount: toDollars(last.amountMilliunits, decimalDigits),
          annual_cost: toDollars(series.annualMilliunits, decimalDigits),
          first_date: billings[0].date,
          last_date: last.date,
          next_expected_date: series.nextExpected,
          possibly_lapsed: series.possiblyLapsed,
          already_scheduled: scheduledPayees.has(series.key),
        },
      };
    });

    const activeAnnualMilliunits = found
      .filter((item) => !item.row.possibly_lapsed)
      .reduce((sum, item) => sum + item.annualMilliunits, 0);

    return {
      content: [{
        type: "text" as const,
        text: JSON.stringify({
          since_date: sinceDate,
          count: found.length,
          annual_cost_active: toDollars(activeAnnualMilliunits, decimalDigits),
          recurring: found.map((item) => item.row),
        }, null, 2),
      }],
    };
  } catch (error) {
    console.error("Error detecting recurring transactions:", error);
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
