import { resolvePlanId } from "./planId.js";
import { z } from "zod";
import * as ynab from "ynab";
import { getErrorMessage } from "./errorUtils.js";
import { getDecimalDigits, toDollars } from "./money.js";

export const name = "ynab_list_accounts";
export const description = "Lists all accounts in a plan with balances, note, direct-import status and when each was last reconciled. Useful for finding account IDs when creating transactions.";
export const inputSchema = {
  planId: z.string().optional().describe("The plan ID (optional, defaults to YNAB_PLAN_ID; budgetId is a deprecated alias)"),
  budgetId: z.string().optional().describe("Deprecated alias of planId (still accepted)"),
  includeClosedAccounts: z.boolean().optional().describe("Include closed accounts in the list (default: false)"),
};

interface ListAccountsInput {
  planId?: string;
  budgetId?: string;
  includeClosedAccounts?: boolean;
}


export async function execute(input: ListAccountsInput, api: ynab.API) {
  try {
    const budgetId = resolvePlanId(input);
    const includeClosedAccounts = input.includeClosedAccounts ?? false;

    console.error(`Listing accounts for budget ${budgetId}`);
    const [response, decimalDigits] = await Promise.all([
      api.accounts.getAccounts(budgetId),
      getDecimalDigits(api, budgetId),
    ]);

    // Filter and format accounts
    const accounts = response.data.accounts
      .filter((account) => !account.deleted && (includeClosedAccounts || !account.closed))
      .map((account) => ({
        id: account.id,
        name: account.name,
        type: account.type,
        on_budget: account.on_budget,
        closed: account.closed,
        balance: toDollars(account.balance, decimalDigits),
        cleared_balance: toDollars(account.cleared_balance, decimalDigits),
        uncleared_balance: toDollars(account.uncleared_balance, decimalDigits),
        transfer_payee_id: account.transfer_payee_id,
        note: account.note ?? null,
        last_reconciled_at: account.last_reconciled_at ?? null,
        direct_import_linked: account.direct_import_linked ?? null,
        direct_import_in_error: account.direct_import_in_error ?? null,
      }));

    return {
      content: [{
        type: "text" as const,
        text: JSON.stringify({
          accounts,
          account_count: accounts.length,
        }, null, 2),
      }],
    };
  } catch (error) {
    console.error("Error listing accounts:", error);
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
