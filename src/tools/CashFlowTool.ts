import { resolvePlanId } from "./planId.js";
import { z } from "zod";
import * as ynab from "ynab";
import { getErrorMessage } from "./errorUtils.js";
import { getDecimalDigits, toDollars } from "./money.js";
import { todayUtc } from "./dates.js";

export const name = "ynab_cash_flow";
export const description = "Income versus spending, month by month, so you can see whether you are running a surplus: each month's income, spent, net and budgeted, then total_income, total_spent, net and average_monthly_net over the window, amounts in the plan's currency. Uses YNAB's own monthly totals rather than re-adding transactions, so spent is the month's category activity, which refunds booked to a category reduce, unlike the gross outflows of ynab_spending_by_category. The current month (in UTC) is marked partial and left out of average_monthly_net whenever a full month is in the window (average_months says how many months it covers); months after the current one are left out. For a projected balance, use ynab_balance_forecast; for where the money went, ynab_spending_by_category or ynab_spending_by_payee.";
export const inputSchema = {
  planId: z.string().optional().describe("The plan ID (optional, defaults to YNAB_PLAN_ID; budgetId is a deprecated alias)"),
  budgetId: z.string().optional().describe("Deprecated alias of planId (still accepted)"),
  months: z.number().int().positive().optional().describe("How many of the most recent months to report on, the current month included (default: 6)"),
  sinceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe("Only include months on or after this date (ISO format: 2024-01-01). Overrides the months count."),
};

interface CashFlowInput {
  planId?: string;
  budgetId?: string;
  months?: number;
  sinceDate?: string;
}


export async function execute(input: CashFlowInput, api: ynab.API) {
  try {
    const budgetId = resolvePlanId(input);

    const [response, decimalDigits] = await Promise.all([
      api.months.getPlanMonths(budgetId),
      getDecimalDigits(api, budgetId),
    ]);
    const allMonths: ynab.MonthSummary[] = response.data.months
      .filter((month) => !month.deleted)
      .sort((a, b) => a.month.localeCompare(b.month));

    // YNAB lists months ahead of today once money is assigned to them. They
    // have no income or spending yet, so they would only dilute the figures.
    const currentMonth = `${todayUtc().slice(0, 7)}-01`;
    const pastMonths = allMonths.filter((month) => month.month <= currentMonth);

    const selected = input.sinceDate
      ? pastMonths.filter((month) => month.month >= input.sinceDate!)
      : pastMonths.slice(-(input.months ?? 6));

    const months = selected.map((month) => ({
      month: month.month,
      income: toDollars(month.income, decimalDigits),
      spent: toDollars(-month.activity, decimalDigits),
      net: toDollars(month.income + month.activity, decimalDigits),
      budgeted: toDollars(month.budgeted, decimalDigits),
      ...(month.month === currentMonth ? { partial: true } : {}),
    }));

    const totalIncomeMilliunits = selected.reduce((sum, month) => sum + month.income, 0);
    const totalSpentMilliunits = selected.reduce((sum, month) => sum - month.activity, 0);
    const netMilliunits = totalIncomeMilliunits - totalSpentMilliunits;

    // The month still running would drag the average down mid-month (income
    // often lands early, spending all month), so average the full months
    // only, unless the window holds nothing else.
    const fullMonths = selected.filter((month) => month.month < currentMonth);
    const averaged = fullMonths.length > 0 ? fullMonths : selected;
    const averagedNetMilliunits = averaged.reduce((sum, month) => sum + month.income + month.activity, 0);

    return {
      content: [{
        type: "text" as const,
        text: JSON.stringify({
          month_count: months.length,
          total_income: toDollars(totalIncomeMilliunits, decimalDigits),
          total_spent: toDollars(totalSpentMilliunits, decimalDigits),
          net: toDollars(netMilliunits, decimalDigits),
          average_monthly_net: averaged.length > 0
            ? toDollars(averagedNetMilliunits / averaged.length, decimalDigits)
            : 0,
          average_months: averaged.length,
          months,
        }, null, 2),
      }],
    };
  } catch (error) {
    console.error("Error getting cash flow:", error);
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
