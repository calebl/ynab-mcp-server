---
name: ynab-tool-development
description: Use when adding or changing a YNAB MCP tool, YNAB API/SDK integration, transaction-listing call, or SDK version.
---

## Adding New Tools

### Before adding a tool
Check whether the behavior fits as an option on an existing tool (a new filter, date bound, or output mode) before creating a new one. Add a new tool only when no existing tool covers the same data and intent, and say in the PR which existing tools were considered and why they didn't fit. Overlapping tools make the model more likely to pick the wrong one.

1. Create `src/tools/MyTool.ts`. Tool names start with `ynab_`. Return JSON
   text; on failure return `toolError(getErrorMessage(error))`, which sets
   `isError: true` and reads YNAB's error detail. Amounts come from the API in
   milliunits: convert them with `toDollars` and the plan's decimal digits
   (`getDecimalDigits`) rather than dividing by 1000, so the tool answers in the
   plan's currency.

```typescript
import { z } from "zod";
import * as ynab from "ynab";
import { getErrorMessage, toolError } from "./errorUtils.js";
import { getDecimalDigits, toDollars } from "./money.js";
import { resolvePlanId } from "./planId.js";

export const name = "ynab_my_tool";
export const description = "What this tool returns (fields, units, sign, order, defaults), and which sibling tool to use instead for nearby questions.";
export const inputSchema = {
  planId: z.string().optional().describe("The plan ID (optional, defaults to YNAB_PLAN_ID; budgetId is a deprecated alias)"),
  budgetId: z.string().optional().describe("Deprecated alias of planId (still accepted)"),
  accountId: z.string().describe("Description of required param"),
};

interface MyToolInput {
  planId?: string;
  budgetId?: string;
  accountId: string;
}

export async function execute(input: MyToolInput, api: ynab.API) {
  try {
    const planId = resolvePlanId(input);
    const [response, decimalDigits] = await Promise.all([
      api.accounts.getAccountById(planId, input.accountId),
      getDecimalDigits(api, planId),
    ]);
    const account = response.data.account;

    return {
      content: [{
        type: "text" as const,
        text: JSON.stringify({
          id: account.id,
          name: account.name,
          balance: toDollars(account.balance, decimalDigits),
        }, null, 2),
      }],
    };
  } catch (error) {
    return toolError(getErrorMessage(error));
  }
}
```

   (`src/registry.ts` also turns a thrown error or a `{ success: false }` reply
   into `isError: true`, and explains a stale default plan, but a tool should
   not rely on that for its own errors.)

2. Register in `src/registry.ts`: import the module and add it to the `tools`
   array. Every entry point builds from this one list: the stdio server
   (`src/index.ts`), the HTTP server (`src/httpServer.ts`), the Worker
   (`src/worker/mcp.ts`) and the public demo Worker (`src/worker/demo/`), so
   registering here serves the tool from all four.

```typescript
import * as MyTool from "./tools/MyTool.js";

export const tools: ToolEntry[] = [
  // ...
  { title: "My Tool", module: MyTool, writes: false },
];
```

   Set `writes: true` for any tool that changes data in YNAB. `YNAB_READ_ONLY`
   filters on that flag, so a mislabelled tool would be exposed in a deployment
   meant to be read-only. In sample mode (and the public demo) write tools are
   listed but refuse before they run, so a write tool needs nothing more there.

3. Make it work in sample mode. `--sample` and the public demo answer YNAB's
   GET routes from the made-up plan in `src/sample/`. A read tool that calls a
   route `src/sample/sampleApi.ts` doesn't serve fails there with "Resource not
   found": add the route (and any data it needs in `src/sample/samplePlan.ts`).
   `src/tests/sampleMode.test.ts` calls every read tool in sample mode; give
   yours its minimal arguments in `READ_TOOL_ARGS` if it has required inputs.

4. Add a test in `src/tests/MyTool.test.ts`, and the tool to the README's tool
   table. If a ready-made check-up (an MCP prompt in `src/prompts.ts`) should
   call it, name it there: prompts name only read tools, so they work in
   read-only mode, and `src/tests/prompts.test.ts` checks that.

## YNAB API Reference
- YNAB SDK types: `node_modules/ynab/dist/index.d.ts`
- OpenAPI spec: https://api.ynab.com/papi/open_api_spec.yaml
- The API works in milliunits; tools expose plain currency amounts instead. Convert with `toDollars`/`toMilliunits` from `src/tools/money.ts` rather than open-coding `* 1000`.

## YNAB API and SDK behavior

See https://api.ynab.com/ for the API reference and https://github.com/ynab/ynab-sdk-js for the SDK source and 4.x release notes.

- Transaction listing endpoints filter server-side only by a since date, an until date, and a single `type` of either `uncategorized` or `unapproved` (see `GetTransactionsTypeEnum` in `node_modules/ynab/dist/apis/TransactionsApi.d.ts`). Approval state, cleared state, and payee are never filterable server-side; filter those in code.
- YNAB's built-in payees "Starting Balance", "Manual Balance Adjustment", and "Reconciliation Balance Adjustment" carry no distinguishing field on the `Payee` model — match on exact name.
- SDK 4.x renamed budget to plan internally (`planId` parameters, `PlansApi`, response fields `data.plan`, `data.plans`, `default_plan`). This server uses `planId` as the canonical tool input; `src/tools/planId.ts` owns compatibility and precedence for the legacy aliases.
- SDK 4.x inserted `untilDate` before `type` in every transaction-listing method signature, so a positional call that only wants a `type` filter must pass an explicit `undefined` for `untilDate`.
- `internal: true` on a category group does not mean a system group: YNAB also sets it on the starter groups a new plan comes with (Bills, Needs, Wants), which take categories like any other group. Identify system groups by name (`Internal Master Category`, `Hidden Categories`, plus `Credit Card Payments`). On categories, `internal` is reliable (Inflow: Ready to Assign, Uncategorized).
- The SDK can `createCategoryGroup`, `createCategory` and `updateCategory` (name, note, group, `goal_target`, `goal_target_date`), but has no `hidden` field and no delete, so anything a tool creates must be removed by hand in the app. Setting `goal_target` creates a NEED goal.
- `updateCategory` with an empty `category` object fails with "param is missing or the value is empty or invalid: category"; skip the request when there is nothing to change. Its patch type (`ExistingCategory`) types `note` as `string`, so clear a note with `""`, not `null`.
- Mocked SDK tests can't catch these. Before shipping a new write tool, run it once against a real plan in a throwaway group.
