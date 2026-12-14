import { resolvePlanId } from "./planId.js";
import { z } from "zod";
import * as ynab from "ynab";
import { getErrorMessage } from "./errorUtils.js";
import { todayUtc } from "./dates.js";
import { buildYearInReview, defaultYear, firstPlanMonth, mapLimit, type CurrencyFormatLike } from "./yearInReview.js";

export const name = "ynab_year_in_review";
export const description = "A year in review of one plan, read-only, for a question like \"give me my 2026 budget year in review\": income, spending and what was saved, the biggest categories and payees, the best and toughest months, assigned against spent from the plan, recurring charges found (and ones that stopped), age of money, a comparison with the same period of the year before, plain-language facts, and a share_card of shares and counts with no amounts or payee names. Works for any year, including the one still running (figures to today) and a plan that started during the year. Present it with the headline and a few facts first; offer the share_card for posting, always with its check_before_sharing line. Amounts are in the plan's currency (see currency): one plan per call, so for several plans call once per plan and never add amounts across plans. Transfers between your accounts and credit card payments are not spending; refunds are netted. Costs at most 16 YNAB API requests (YNAB allows 200 an hour): settings, accounts, months, one read of transactions over this year and the two before, and one per month of the year.";
export const inputSchema = {
  planId: z.string().optional().describe("The plan ID (optional, defaults to YNAB_PLAN_ID; budgetId is a deprecated alias)"),
  budgetId: z.string().optional().describe("Deprecated alias of planId (still accepted)"),
  year: z.number().int().min(2000).max(2100).optional().describe("The calendar year to review, e.g. 2026. Defaults to the current year, or to last year during January. A year still running is reviewed up to today."),
  top: z.number().int().min(1).max(20).optional().describe("How many categories, payees and recurring charges to list (default: 5)"),
};

interface YearInReviewInput {
  planId?: string;
  budgetId?: string;
  year?: number;
  top?: number;
}

/** Months the review needs details for: the plan's months in the year, up to `until`. */
function monthsToRead(start: string | null, year: number, until: string): string[] {
  const months: string[] = [];
  for (let m = 1; m <= 12; m += 1) {
    const month = `${year}-${String(m).padStart(2, "0")}-01`;
    if (month <= until && (!start || month >= start)) months.push(month);
  }
  return months;
}

export async function execute(input: YearInReviewInput, api: ynab.API) {
  try {
    const planId = resolvePlanId(input);
    const today = todayUtc();
    const year = input.year ?? defaultYear(today);
    if (`${year}-01-01` > today) throw new Error(`${year} has not started yet.`);
    const until = `${year}-12-31` < today ? `${year}-12-31` : today;

    // Optional reads degrade the report rather than fail it; the transactions are required.
    const optional = <T>(read: Promise<T>) => read.catch((error: unknown) => {
      console.error("Year in review: an optional read failed:", error);
      return null;
    });
    const [settings, accounts, monthSummaries, transactions] = await Promise.all([
      optional(api.plans.getPlanSettingsById(planId).then((response) => response.data.settings.currency_format ?? null)),
      optional(api.accounts.getAccounts(planId).then((response) => response.data.accounts)),
      optional(api.months.getPlanMonths(planId).then((response) => response.data.months)),
      api.transactions.getTransactions(planId, `${year - 2}-01-01`, until).then((response) => response.data.transactions),
    ]);

    // Month details, four at a time. The first failure (a rate limit, say) stops the
    // rest; the months already read still serve the report, and it says what is missing.
    let failed = false;
    const loaded = await mapLimit(monthsToRead(firstPlanMonth(monthSummaries, transactions), year, until), 4, async (month) => {
      if (failed) return null;
      try {
        return (await api.months.getPlanMonth(planId, month)).data.month;
      } catch (error) {
        failed = true;
        console.error(`Year in review: could not read ${month}:`, error);
        return null;
      }
    });
    const monthDetails = loaded.filter((detail): detail is ynab.MonthDetail => detail !== null);

    const report = buildYearInReview({
      year,
      today,
      transactions,
      accounts,
      monthSummaries,
      monthDetails,
      currency: settings as CurrencyFormatLike | null,
      topN: input.top ?? 5,
    });

    return {
      content: [{ type: "text" as const, text: JSON.stringify(report, null, 2) }],
    };
  } catch (error) {
    console.error("Error building year in review:", error);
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
