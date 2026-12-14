import { z } from "zod";
import * as ynab from "ynab";
import { getErrorMessage, toolError } from "./errorUtils.js";

export const name = "ynab_list_plans";
export const description = "Lists every YNAB plan (budget) this server can read, with each one's id, name, last_modified_on, first_month, last_month, date_format and currency_format. Call it to find the planId that every other tool takes: when the user names a plan, works with more than one, or a tool reports that no plan is set or the configured plan can't be found. Other tools fall back to the YNAB_PLAN_ID setting when planId is left out. For a plan's balances and categories, use ynab_plan_summary. The server only reads YNAB unless it is started with YNAB_READ_ONLY=false, which adds tools that create, edit, import and delete transactions, assign and move money, and create or edit categories, payees and scheduled transactions.";
export const inputSchema = {};

export async function execute(_input: Record<string, unknown>, api: ynab.API) {
  try {
    if (!process.env.YNAB_API_TOKEN) {
      return toolError("YNAB API Token is not set");
    }

    console.error("Listing plans");
    const plansResponse = await api.plans.getPlans();
    console.error(`Found ${plansResponse.data.plans.length} plans`);

    const plans = plansResponse.data.plans.map((plan) => {
      const { id, name, last_modified_on, first_month, last_month, date_format, currency_format } = plan;
      // Optional metadata that YNAB leaves out (or returns as null) is omitted rather than emitted.
      const optional = { last_modified_on, first_month, last_month, date_format, currency_format };
      return {
        id,
        name,
        ...Object.fromEntries(Object.entries(optional).filter(([, value]) => value != null)),
      };
    });

    return {
      content: [{ type: "text" as const, text: JSON.stringify(plans, null, 2) }]
    };
  } catch (error: unknown) {
    console.error("Error listing plans:", error);
    return toolError(getErrorMessage(error));
  }
}