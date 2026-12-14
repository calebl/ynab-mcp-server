import { resolvePlanId } from "./planId.js";
import { z } from "zod";
import * as ynab from "ynab";
import { getErrorMessage } from "./errorUtils.js";
import { getDecimalDigits } from "./money.js";
import { formatCategory } from "./categoryFormat.js";

export const name = "ynab_list_categories";
export const description = "Lists categories grouped by category group, with goal info: each category's id, name, group, note, budgeted, activity and balance (in the plan's currency) and its goal type, target, date, cadence, percentage complete and amount under funded. Without month the figures are for the current month; pass month for another plan month, or includeHidden for hidden groups and categories. Use it to find a category id (such as ynab_get_transactions' categoryId) or to read every category's goal; for the month's overspent and underfunded categories use ynab_plan_summary, and for spending totals over a date range ynab_spending_by_category.";
export const inputSchema = {
  planId: z.string().optional().describe("The plan ID (optional, defaults to YNAB_PLAN_ID; budgetId is a deprecated alias)"),
  budgetId: z.string().optional().describe("Deprecated alias of planId (still accepted)"),
  month: z.string().regex(/^(current|\d{4}-\d{2}-01)$/).optional().describe("Return each category's budgeted, activity, balance and goal values for this plan month: ISO first-of-month date (e.g. 2024-01-01) or 'current'."),
  includeHidden: z.boolean().optional().describe("Include hidden category groups and hidden categories (default false)"),
};

interface ListCategoriesInput {
  planId?: string;
  budgetId?: string;
  month?: string;
  includeHidden?: boolean;
}


export async function execute(input: ListCategoriesInput, api: ynab.API) {
  try {
    const budgetId = resolvePlanId(input);

    console.error(`Listing categories for budget ${budgetId}`);
    const [response, monthResponse, decimalDigits] = await Promise.all([
      api.categories.getCategories(budgetId),
      input.month !== undefined ? api.months.getPlanMonth(budgetId, input.month) : Promise.resolve(undefined),
      getDecimalDigits(api, budgetId),
    ]);

    const monthCategories = monthResponse
      ? new Map(monthResponse.data.month.categories.map((c) => [c.id, c]))
      : undefined;
    const keep = (row: { deleted: boolean; hidden: boolean }) =>
      !row.deleted && (input.includeHidden === true || !row.hidden);

    // Format the response with category groups and their categories
    const categoryGroups = response.data.category_groups
      .filter(keep)
      .map((group) => ({
        id: group.id,
        name: group.name,
        hidden: group.hidden,
        deleted: group.deleted,
        categories: group.categories
          .map((cat) => (monthCategories ? monthCategories.get(cat.id) : cat))
          .filter((cat): cat is ynab.Category => cat !== undefined)
          .filter(keep)
          .map((cat) => formatCategory(cat, decimalDigits)),
      }));

    const totalCategories = categoryGroups.reduce(
      (sum, group) => sum + group.categories.length,
      0
    );

    return {
      content: [{
        type: "text" as const,
        text: JSON.stringify({
          month: monthResponse?.data.month.month,
          category_groups: categoryGroups,
          group_count: categoryGroups.length,
          category_count: totalCategories,
        }, null, 2),
      }],
    };
  } catch (error) {
    console.error("Error listing categories:", error);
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
