import { describe, expect, it, vi } from "vitest";
import * as ynab from "ynab";

import * as ApplyTool from "../tools/ApplyCategorySuggestionsTool.js";
import { contentFingerprint } from "../tools/SuggestCategoriesTool.js";

function transaction(overrides: Record<string, unknown> = {}) {
  return {
    id: "txn-1",
    date: "2026-09-12",
    amount: -12500,
    memo: "weekly shop",
    cleared: "cleared",
    approved: false,
    account_id: "account-uuid",
    account_name: "Checking",
    payee_id: "payee-uuid",
    payee_name: "Market",
    category_id: null,
    category_name: null,
    transfer_account_id: null,
    import_payee_name: "MARKET 123",
    import_payee_name_original: "MARKET #123",
    subtransactions: [],
    deleted: false,
    ...overrides,
  };
}

function makeApi(currentTransaction: ReturnType<typeof transaction>, payees: any[] = []) {
  return {
    transactions: {
      getTransactionById: vi.fn().mockResolvedValue({
        data: { transaction: currentTransaction },
      }),
      updateTransactions: vi.fn(),
    },
    categories: {
      getCategories: vi.fn().mockResolvedValue({
        data: {
          category_groups: [{
            id: "group-everyday",
            name: "Everyday",
            hidden: false,
            deleted: false,
            categories: [{
              id: "cat-grocery",
              category_group_id: "group-everyday",
              name: "Groceries",
              hidden: false,
              deleted: false,
              budgeted: 0,
              activity: 0,
              balance: 0,
            }],
          }],
        },
      }),
    },
    payees: {
      getPayees: vi.fn().mockResolvedValue({
        data: { payees },
      }),
    },
  };
}

async function execute(
  currentTransaction: ReturnType<typeof transaction>,
  expectedFingerprint: string,
  options: { dryRun?: boolean; updatedTransaction?: ReturnType<typeof transaction>; payees?: any[] } = {},
) {
  const api = makeApi(currentTransaction, options.payees);
  if (options.updatedTransaction) {
    api.transactions.updateTransactions.mockResolvedValue({
      data: { transactions: [options.updatedTransaction] },
    });
  }
  const response = await ApplyTool.execute({
    planId: "plan-id",
    dry_run: options.dryRun,
    suggestions: [{
      transaction_id: "txn-1",
      category_id: "cat-grocery",
      expected_content_fingerprint: expectedFingerprint,
    }],
  }, api as unknown as ynab.API);

  return { api, output: JSON.parse(response.content[0].text) };
}

describe("ApplyCategorySuggestionsTool", () => {
  it("applies an explicit suggestion without approving and returns its undo manifest", async () => {
    const currentTransaction = transaction();
    const expectedFingerprint = await contentFingerprint(currentTransaction as ynab.TransactionDetail);
    const { api, output } = await execute(currentTransaction, expectedFingerprint, {
      updatedTransaction: transaction({ category_id: "cat-grocery", category_name: "Groceries" }),
    });

    expect(api.transactions.updateTransactions).toHaveBeenCalledWith("plan-id", {
      transactions: [{ id: "txn-1", category_id: "cat-grocery" }],
    });
    expect(output).toMatchObject({
      success: true,
      dry_run: false,
      undo_manifest: [{
        transaction_id: "txn-1",
        category_id: null,
        approved: false,
        requested_category_id: "cat-grocery",
      }],
      rows: [{ transaction_id: "txn-1", status: "applied" }],
    });
  });

  it("validates a dry run and does not write", async () => {
    const currentTransaction = transaction();
    const expectedFingerprint = await contentFingerprint(currentTransaction as ynab.TransactionDetail);
    const { api, output } = await execute(currentTransaction, expectedFingerprint, { dryRun: true });

    expect(api.transactions.updateTransactions).not.toHaveBeenCalled();
    expect(output).toMatchObject({
      success: true,
      dry_run: true,
      undo_manifest: [{ transaction_id: "txn-1", category_id: null, approved: false }],
      rows: [{ transaction_id: "txn-1", status: "would_apply" }],
    });
  });

  it("rejects a stale suggestion without writing", async () => {
    const expectedFingerprint = await contentFingerprint(transaction({ memo: "old memo" }) as ynab.TransactionDetail);
    const { api, output } = await execute(transaction({ memo: "changed memo" }), expectedFingerprint);

    expect(output.rows).toEqual([expect.objectContaining({
      transaction_id: "txn-1",
      status: "rejected",
      reason: "fingerprint_mismatch",
    })]);
    expect(api.transactions.updateTransactions).not.toHaveBeenCalled();
  });

  it("treats a retried successful suggestion as already applied", async () => {
    const expectedFingerprint = await contentFingerprint(transaction() as ynab.TransactionDetail);
    const { api, output } = await execute(
      transaction({ category_id: "cat-grocery", category_name: "Groceries" }),
      expectedFingerprint,
    );

    expect(output.rows).toEqual([expect.objectContaining({
      transaction_id: "txn-1",
      status: "already_applied",
    })]);
    expect(api.transactions.updateTransactions).not.toHaveBeenCalled();
  });

  it.each([
    ["approved", { approved: true }, "approved"],
    ["reconciled", { cleared: "reconciled" }, "reconciled"],
    ["deleted", { deleted: true }, "deleted"],
    ["starting balance", { payee_name: "Starting Balance" }, "balance_adjustment"],
    ["manual balance adjustment", { payee_name: "Manual Balance Adjustment" }, "balance_adjustment"],
    ["reconciliation balance adjustment", { payee_name: "Reconciliation Balance Adjustment" }, "balance_adjustment"],
  ])("rejects a %s transaction refetched before apply", async (_state, overrides, reason) => {
    const currentTransaction = transaction(overrides);
    const expectedFingerprint = await contentFingerprint(currentTransaction as ynab.TransactionDetail);
    const { api, output } = await execute(currentTransaction, expectedFingerprint);

    expect(output.rows).toEqual([expect.objectContaining({
      transaction_id: "txn-1",
      status: "rejected",
      reason,
    })]);
    expect(api.transactions.updateTransactions).not.toHaveBeenCalled();
  });

  it("rejects a transfer identified through its payee's transfer_account_id", async () => {
    const currentTransaction = transaction({ payee_id: "transfer-payee", transfer_account_id: null });
    const expectedFingerprint = await contentFingerprint(currentTransaction as ynab.TransactionDetail);
    const { api, output } = await execute(currentTransaction, expectedFingerprint, {
      payees: [{ id: "transfer-payee", name: "Transfer : Savings", transfer_account_id: "acct-savings", deleted: false }],
    });

    expect(output.rows).toEqual([expect.objectContaining({
      transaction_id: "txn-1",
      status: "rejected",
      reason: "transfer",
    })]);
    expect(api.transactions.updateTransactions).not.toHaveBeenCalled();
  });

  it("fails without writing when the plan's payees can't be loaded", async () => {
    const currentTransaction = transaction();
    const expectedFingerprint = await contentFingerprint(currentTransaction as ynab.TransactionDetail);
    const api = makeApi(currentTransaction);
    api.payees.getPayees.mockRejectedValue(new Error("payees unavailable"));

    const response = await ApplyTool.execute({
      planId: "plan-id",
      suggestions: [{
        transaction_id: "txn-1",
        category_id: "cat-grocery",
        expected_content_fingerprint: expectedFingerprint,
      }],
    }, api as unknown as ynab.API);
    const output = JSON.parse(response.content[0].text);

    expect(api.payees.getPayees).toHaveBeenCalledWith("plan-id");
    expect(output).toEqual({ success: false, error: expect.stringContaining("payees unavailable") });
    expect(api.transactions.updateTransactions).not.toHaveBeenCalled();
  });
});
