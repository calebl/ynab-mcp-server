import { z } from "zod";
import * as ynab from "ynab";

export const name = "ynab_import_transactions";
export const description = "Deprecated: imports nothing and will be removed in a following release. YNAB deprecated the API call behind it: YNAB now imports transactions on linked accounts by itself, and the call performs no import. This tool no longer calls YNAB; it only says so. To see transactions YNAB has imported, use ynab_get_transactions.";
export const inputSchema = {
  planId: z.string().optional().describe("Ignored; kept so existing calls still work"),
  budgetId: z.string().optional().describe("Ignored; kept so existing calls still work"),
};

interface ImportTransactionsInput {
  planId?: string;
  budgetId?: string;
}

export const DEPRECATION_MESSAGE =
  "Nothing was imported. YNAB deprecated its import API call: it now imports transactions on linked accounts by itself, " +
  "and the call performs no import. This tool is deprecated and will be removed in a following release. " +
  "Use ynab_get_transactions to see transactions YNAB has already imported.";

// YNAB's API still accepts the import call for backwards compatibility, but it
// performs no import and always answers with an empty list (ynab 5.x marks
// importTransactions @deprecated). So this tool spends none of the token's hourly
// requests on it and returns the notice, in the shape it always returned.
export async function execute(_input: ImportTransactionsInput, _api: ynab.API) {
  return {
    content: [{
      type: "text" as const,
      text: JSON.stringify({
        success: true,
        deprecated: true,
        imported_count: 0,
        transaction_ids: [],
        message: DEPRECATION_MESSAGE,
      }, null, 2),
    }],
  };
}
