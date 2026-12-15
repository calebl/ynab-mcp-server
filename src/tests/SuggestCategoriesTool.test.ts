import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as ynab from "ynab";

import * as Tool from "../tools/SuggestCategoriesTool.js";

function category(id: string, name: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    category_group_id: "group-everyday",
    name,
    hidden: false,
    deleted: false,
    budgeted: 0,
    activity: 0,
    balance: 0,
    ...overrides,
  };
}

function group(id: string, name: string, categories: any[], overrides: Record<string, unknown> = {}) {
  return { id, name, hidden: false, deleted: false, categories, ...overrides };
}

function transaction(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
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

function history(id: string, categoryId: string, overrides: Record<string, unknown> = {}) {
  return transaction(id, {
    date: "2026-08-01",
    category_id: categoryId,
    category_name: categoryId,
    ...overrides,
  });
}

function makeApi(options: {
  candidates?: any[];
  history?: any[];
  groups?: any[];
  payees?: any[];
  accounts?: any[];
} = {}) {
  const candidates = options.candidates ?? [transaction("txn-1")];
  const oldTransactions = options.history ?? [];
  return {
    transactions: {
      getTransactions: vi.fn().mockImplementation(
        async (
          _budgetId: string,
          _sinceDate?: string,
          _untilDate?: string,
          type?: ynab.GetTransactionsTypeEnum,
        ) => ({
          data: {
            transactions: type === ynab.GetTransactionsTypeEnum.Unapproved
              ? candidates
              : oldTransactions,
          },
        }),
      ),
      getTransactionById: vi.fn().mockImplementation(async (_budgetId: string, transactionId: string) => {
        const found = candidates.find((candidate) => candidate.id === transactionId);
        if (!found) throw new Error("not found");
        return { data: { transaction: found } };
      }),
    },
    categories: {
      getCategories: vi.fn().mockResolvedValue({
        data: { category_groups: options.groups ?? [group("group-everyday", "Everyday", [category("cat-grocery", "Groceries"), category("cat-dining", "Dining Out")])] },
      }),
    },
    payees: {
      getPayees: vi.fn().mockResolvedValue({
        data: { payees: options.payees ?? [{ id: "payee-uuid", name: "Market", transfer_account_id: null, deleted: false }] },
      }),
    },
    accounts: {
      getAccounts: vi.fn().mockResolvedValue({
        data: { accounts: options.accounts ?? [{ id: "account-uuid", name: "Checking", type: "checking", on_budget: true, deleted: false }] },
      }),
    },
  };
}

function choiceResponse(answers: Record<string, unknown>, usage = { input_tokens: 1000, output_tokens: 50 }) {
  return new Response(JSON.stringify({ model: Tool.PINNED_MODEL, answers, usage }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

function answer(choice: string, confidence: number, probabilities: Record<string, number>) {
  return { type: "choice", choice, confidence, probabilities };
}

/**
 * Categorized outflows from many one-off payees, so none gives the candidate
 * exact-payee history: half "Lumen Pantry" dining, half "Zephyr Depot" groceries.
 */
function priorHistory(perCategory: number) {
  return Array.from({ length: perCategory * 2 }, (_value, index) => {
    const dining = index % 2 === 0;
    return history(`prior-${index}`, dining ? "cat-dining" : "cat-grocery", {
      payee_id: `payee-prior-${index}`,
      payee_name: dining ? `Lumen Pantry ${index}` : `Zephyr Depot ${index}`,
      import_payee_name: dining ? `LUMEN PANTRY ${index}` : `ZEPHYR DEPOT ${index}`,
      import_payee_name_original: null,
    });
  });
}

async function result(input: any, api: any) {
  const response = await Tool.execute(input, api as ynab.API);
  return JSON.parse(response.content[0].text);
}

describe("SuggestCategoriesTool", () => {
  beforeEach(() => {
    process.env.YNAB_BUDGET_ID = "budget-id";
    process.env.YNAB_AI_CATEGORIZATION = "true";
    process.env.TYPESAFE_API_KEY = "typesafe-test-secret";
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    delete process.env.YNAB_AI_CATEGORIZATION;
    delete process.env.TYPESAFE_API_KEY;
    delete process.env.YNAB_AI_TYPICAL_PAYEES;
  });

  it("is disabled unless both the explicit flag and API key are present", async () => {
    delete process.env.YNAB_AI_CATEGORIZATION;
    const api = makeApi();

    const output = await result({}, api);

    expect(output).toMatchObject({
      success: false,
      error: expect.stringContaining("disabled"),
      requested_model: Tool.PINNED_MODEL,
      model: Tool.PINNED_MODEL,
      provider_calls: 0,
      usage: {
        input_tokens: 0,
        output_tokens: 0,
        projected_cost_usd: 0,
      },
    });
    expect(api.transactions.getTransactions).not.toHaveBeenCalled();
  });

  it("filters real YNAB system-category shapes without hiding ordinary categories", () => {
    const eligible = Tool.getEligibleCategories([
      group("Internal Master Category", "Internal Master Category", [
        category("Immediate Income SubCategory", "Inflow: Ready to Assign"),
        category("Uncategorized", "Uncategorized"),
        category("Split", "Split"),
      ]),
      group("credit-card-payments", "Credit Card Payments", [category("payment-1", "Visa")]),
      group("Hidden Categories", "Hidden Categories", [category("legacy-hidden", "Legacy hidden")]),
      group("hidden", "Hidden", [category("hidden-cat", "Secret")], { hidden: true }),
      group("deleted", "Deleted", [category("deleted-cat", "Gone")], { deleted: true }),
      group("everyday", "Everyday", [
        category("cat-visible", "Groceries"),
        category("cat-hidden", "Hidden child", { hidden: true }),
        category("cat-deleted", "Deleted child", { deleted: true }),
      ]),
    ] as any);

    expect(eligible).toEqual([{
      id: "cat-visible",
      key: "c000",
      groupName: "Everyday",
      name: "Groceries",
    }]);
  });

  it("drops deleted rows, returns deterministic skip reasons, and sends only eligible rows to TypeSafe", async () => {
    const candidates = [
      transaction("deleted", { deleted: true }),
      transaction("row-transfer", { transfer_account_id: "other-account" }),
      transaction("payee-transfer", { payee_id: "transfer-payee" }),
      transaction("deleted-payee-transfer", { payee_id: "deleted-transfer-payee" }),
      transaction("split-transfer", { subtransactions: [{ id: "sub-transfer", transaction_id: "split-transfer", amount: -1000, transfer_account_id: "account-2", deleted: false }] }),
      transaction("split", { subtransactions: [{ id: "sub", transaction_id: "split", amount: -1000, deleted: false }] }),
      transaction("categorized", { category_id: "cat-grocery" }),
      transaction("inflow", { amount: 25000 }),
      transaction("eligible"),
    ];
    const api = makeApi({
      candidates,
      // A different payee keeps the eligible row off the exact-payee history rule.
      history: [history("old-grocery", "cat-grocery", { payee_id: "payee-earlier-market" })],
      payees: [
        { id: "payee-uuid", name: "Market", transfer_account_id: null, deleted: false },
        { id: "transfer-payee", name: "Transfer", transfer_account_id: "account-2", deleted: false },
        { id: "deleted-transfer-payee", name: "Old Transfer", transfer_account_id: "account-3", deleted: true },
      ],
    });
    const fetchMock = vi.fn().mockResolvedValue(choiceResponse({
      t00: answer("c001", 0.9, { c000: 0.08, c001: 0.9, leave_uncategorized: 0.02 }),
    }));
    vi.stubGlobal("fetch", fetchMock);

    const output = await result({ transactionIds: candidates.map((candidate) => candidate.id) }, api);

    expect(output.transactions.map((row: any) => [row.transaction_id, row.status])).toEqual([
      ["row-transfer", "skipped_transfer"],
      ["payee-transfer", "skipped_transfer"],
      ["deleted-payee-transfer", "skipped_transfer"],
      ["split-transfer", "skipped_transfer"],
      ["split", "skipped_split"],
      ["categorized", "skipped_already_categorized"],
      ["inflow", "skipped_inflow"],
      ["eligible", "needs_review"],
    ]);
    expect(output.transactions.find((row: any) => row.transaction_id === "row-transfer").history).toMatchObject({
      sample_size: 1,
      dominant_category_id: "cat-grocery",
      agreement: "not_applicable",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const request = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(request.state.transactions).toHaveLength(1);
    expect(request.state.transactions[0]).toMatchObject({
      payee_name: "Market",
      amount: -12.5,
      direction: "outflow",
      account: { name: "Checking", type: "checking", on_budget: true },
    });
  });

  it("uses an unanimous three-row exact-payee history rule without a model call", async () => {
    const api = makeApi({ history: [
      history("old-1", "cat-grocery"),
      history("old-2", "cat-grocery", { date: "2026-07-01" }),
      history("old-3", "cat-grocery", { date: "2026-06-01" }),
    ] });
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const output = await result({}, api);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(output.transactions[0]).toMatchObject({
      transaction_id: "txn-1",
      status: "suggested",
      source: "history_rule",
      proposed_category: { id: "cat-grocery", group_name: "Everyday", name: "Groceries" },
      model_confidence: null,
      history: { sample_size: 3, dominant_category_id: "cat-grocery", conflict: false },
    });
    expect(output.provider_calls).toBe(0);
    expect(output.usage.input_tokens).toBe(0);
  });

  it("sends similar-name category history to Jev for a truncated payee", async () => {
    const api = makeApi({
      candidates: [transaction("txn-1", { payee_id: "payee-better-bl", payee_name: "Better Bl" })],
      history: [
        history("old-1", "cat-grocery", { payee_id: "payee-better-blend", payee_name: "Better Blend" }),
        history("old-2", "cat-grocery", { payee_id: "payee-better-blend", payee_name: "Better Blend", date: "2026-07-01" }),
        history("old-3", "cat-grocery", { payee_id: "payee-better-blend", payee_name: "Better Blend", date: "2026-06-01" }),
      ],
    });
    const fetchMock = vi.fn().mockResolvedValue(choiceResponse({
      t00: answer("c001", 0.95, { c000: 0.04, c001: 0.95, leave_uncategorized: 0.01 }),
    }));
    vi.stubGlobal("fetch", fetchMock);

    const output = await result({}, api);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const request = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(request.state.transactions[0].similar_name_history).toEqual({
      matched_payee_names: ["Better Blend"],
      category_counts: [{ category_key: "c001", group: "Everyday", name: "Groceries", count: 3 }],
    });
    expect(output.transactions[0]).toMatchObject({
      transaction_id: "txn-1",
      status: "needs_review",
      source: "jev",
      proposed_category: { id: "cat-grocery", name: "Groceries" },
      history: {
        match: "similar_payee_name",
        matched_payee_names: ["Better Blend"],
        sample_size: 3,
        dominant_category_id: "cat-grocery",
        conflict: false,
      },
    });
  });

  it("matches similar payee names that differ only by spacing or punctuation", async () => {
    const api = makeApi({
      candidates: [transaction("txn-1", { payee_id: "payee-walmart", payee_name: "Walmart" })],
      history: [
        history("old-1", "cat-grocery", { payee_id: "payee-wal-mart", payee_name: "Wal-Mart" }),
      ],
    });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(choiceResponse({
      t00: answer("c001", 0.9, { c000: 0.05, c001: 0.9, leave_uncategorized: 0.05 }),
    })));

    const output = await result({}, api);

    expect(output.transactions[0]).toMatchObject({
      source: "jev",
      history: { match: "similar_payee_name", matched_payee_names: ["Wal-Mart"], sample_size: 1 },
    });
  });

  it("matches payee names whose accents use composed and decomposed forms", async () => {
    const api = makeApi({
      candidates: [transaction("txn-1", { payee_id: "payee-composed", payee_name: "Better Café" })],
      history: [
        history("old-1", "cat-dining", { payee_id: "payee-decomposed", payee_name: "Better Café" }),
      ],
    });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(choiceResponse({
      t00: answer("c000", 0.9, { c000: 0.9, c001: 0.05, leave_uncategorized: 0.05 }),
    })));

    const output = await result({}, api);

    expect(output.transactions[0]).toMatchObject({
      source: "jev",
      history: { match: "similar_payee_name", sample_size: 1 },
    });
  });

  it("does not collapse distinct Unicode payee names into the same ASCII suffix", async () => {
    const api = makeApi({
      candidates: [transaction("txn-1", { payee_id: "payee-tokyo", payee_name: "東京 Market" })],
      history: [
        history("old-1", "cat-grocery", { payee_id: "payee-osaka", payee_name: "大阪 Market" }),
      ],
    });
    const fetchMock = vi.fn().mockResolvedValue(choiceResponse({
      t00: answer("leave_uncategorized", 0.9, { c000: 0.05, c001: 0.05, leave_uncategorized: 0.9 }),
    }));
    vi.stubGlobal("fetch", fetchMock);

    const output = await result({}, api);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const request = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(request.state.transactions[0].similar_name_history).toBeNull();
    expect(output.transactions[0]).toMatchObject({
      status: "left_uncategorized",
      source: "jev",
      history: { match: null, matched_payee_names: [], sample_size: 0 },
    });
  });

  it("matches similar payee names in either direction without forcing review on disagreement", async () => {
    const api = makeApi({
      candidates: [transaction("txn-1", { payee_id: "payee-full", payee_name: "Better Blend Market #42" })],
      history: [
        history("old-1", "cat-grocery", { payee_id: "payee-short", payee_name: "BETTER BLEND" }),
        history("old-2", "cat-grocery", { payee_id: "payee-short", payee_name: "BETTER BLEND", date: "2026-07-01" }),
      ],
    });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(choiceResponse({
      t00: answer("c000", 0.95, { c000: 0.95, c001: 0.04, leave_uncategorized: 0.01 }),
    })));

    const output = await result({}, api);

    expect(output.transactions[0]).toMatchObject({
      status: "needs_review",
      source: "jev",
      proposed_category: { id: "cat-dining" },
      history: {
        match: "similar_payee_name",
        sample_size: 2,
        dominant_category_id: "cat-grocery",
        reference_category_id: "cat-grocery",
        conflict: true,
      },
    });
  });

  it("does not let a similar-name prefix collision bypass Jev", async () => {
    const api = makeApi({
      candidates: [transaction("txn-1", { payee_id: "payee-amazon", payee_name: "Amazon" })],
      history: [
        history("old-1", "cat-grocery", { payee_id: "payee-aws", payee_name: "Amazon Web Services" }),
        history("old-2", "cat-grocery", { payee_id: "payee-aws", payee_name: "Amazon Web Services", date: "2026-07-01" }),
        history("old-3", "cat-grocery", { payee_id: "payee-aws", payee_name: "Amazon Web Services", date: "2026-06-01" }),
      ],
    });
    const fetchMock = vi.fn().mockResolvedValue(choiceResponse({
      t00: answer("leave_uncategorized", 0.9, { c000: 0.05, c001: 0.05, leave_uncategorized: 0.9 }),
    }));
    vi.stubGlobal("fetch", fetchMock);

    const output = await result({}, api);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(output.transactions[0]).toMatchObject({
      status: "left_uncategorized",
      source: "jev",
      history: {
        match: "similar_payee_name",
        matched_payee_names: ["Amazon Web Services"],
        sample_size: 3,
      },
    });
  });

  it("prefers exact-payee history over similar payee names", async () => {
    const api = makeApi({
      candidates: [transaction("txn-1", { payee_name: "Better Blend" })],
      history: [
        history("old-1", "cat-dining", { payee_name: "Better Blend" }),
        history("old-2", "cat-dining", { payee_name: "Better Blend", date: "2026-07-01" }),
        history("old-3", "cat-dining", { payee_name: "Better Blend", date: "2026-06-01" }),
        history("old-4", "cat-grocery", { payee_id: "payee-cafe", payee_name: "Better Blend Cafe" }),
      ],
    });
    vi.stubGlobal("fetch", vi.fn());

    const output = await result({}, api);

    expect(output.transactions[0]).toMatchObject({
      status: "suggested",
      source: "history_rule",
      proposed_category: { id: "cat-dining" },
      history: { match: "payee", matched_payee_names: ["Better Blend"], sample_size: 3 },
    });
  });

  it("does not match similar payee names shorter than the minimum length", async () => {
    const api = makeApi({
      candidates: [transaction("txn-1", { payee_id: "payee-uber", payee_name: "Uber" })],
      history: [
        history("old-1", "cat-dining", { payee_id: "payee-uber-eats", payee_name: "Uber Eats" }),
        history("old-2", "cat-dining", { payee_id: "payee-uber-eats", payee_name: "Uber Eats", date: "2026-07-01" }),
        history("old-3", "cat-dining", { payee_id: "payee-uber-eats", payee_name: "Uber Eats", date: "2026-06-01" }),
      ],
    });
    const fetchMock = vi.fn().mockResolvedValue(choiceResponse({
      t00: answer("leave_uncategorized", 0.9, { c000: 0.05, c001: 0.05, leave_uncategorized: 0.9 }),
    }));
    vi.stubGlobal("fetch", fetchMock);

    const output = await result({}, api);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(output.transactions[0]).toMatchObject({
      status: "left_uncategorized",
      source: "jev",
      history: { match: null, matched_payee_names: [], sample_size: 0 },
    });
  });

  it("keeps history-rule suggestions when account loading fails", async () => {
    const api = makeApi({
      candidates: [
        transaction("history-rule"),
        transaction("model-bound", { payee_id: "other-payee", payee_name: "Other Payee" }),
      ],
      history: [
        history("old-1", "cat-grocery"),
        history("old-2", "cat-grocery", { date: "2026-07-01" }),
        history("old-3", "cat-grocery", { date: "2026-06-01" }),
        history("old-dining-1", "cat-dining", { payee_id: "dining-payee-1", payee_name: "Lumen Cafe" }),
        history("old-dining-2", "cat-dining", { payee_id: "dining-payee-2", payee_name: "Nimbus Cafe" }),
        history("old-dining-3", "cat-dining", { payee_id: "dining-payee-3", payee_name: "Velvet Cafe" }),
      ],
    });
    api.accounts.getAccounts.mockRejectedValue(new Error("accounts unavailable"));
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const output = await result({}, api);

    expect(output.transactions).toMatchObject([
      {
        transaction_id: "history-rule",
        status: "suggested",
        source: "history_rule",
        proposed_category: { id: "cat-grocery" },
      },
      {
        transaction_id: "model-bound",
        status: "failed",
        personal_prior: { ranking: expect.any(Array) },
        error: expect.stringContaining("accounts unavailable"),
      },
    ]);
    expect(output.provider_calls).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("suggests from a single exact-payee history row without a model call", async () => {
    const api = makeApi({ history: [history("old-1", "cat-dining")] });
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const output = await result({}, api);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(output.thresholds.history_rule_min_rows).toBe(1);
    expect(output.transactions[0]).toMatchObject({
      status: "suggested",
      source: "history_rule",
      proposed_category: { id: "cat-dining" },
      history: { match: "payee", sample_size: 1, agrees_with_suggestion: true },
    });
  });

  it("proposes the most recently used category for review when exact-payee history disagrees", async () => {
    const api = makeApi({ history: [
      history("old-1", "cat-dining", { date: "2026-08-01" }),
      history("old-2", "cat-grocery", { date: "2026-07-01" }),
      history("old-3", "cat-grocery", { date: "2026-06-01" }),
    ] });
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const output = await result({}, api);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(output.transactions[0]).toMatchObject({
      status: "needs_review",
      source: "history_rule",
      proposed_category: { id: "cat-dining" },
      model_confidence: null,
      top_alternatives: [{ category: { id: "cat-grocery" }, probability: null, history_count: 2 }],
      history: {
        dominant_category_id: "cat-grocery",
        last_used_category_id: "cat-dining",
        reference_category_id: "cat-dining",
        agrees_with_suggestion: true,
        conflict: false,
      },
    });
  });

  it("suggests from the personal prior at or above its probability threshold without a model call", async () => {
    const api = makeApi({
      candidates: [transaction("txn-1", {
        payee_id: "payee-new",
        payee_name: "Lumen Pantry Uptown",
        import_payee_name: "LUMEN PANTRY UPTOWN",
        import_payee_name_original: null,
      })],
      history: priorHistory(30),
    });
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const output = await result({}, api);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(output.personal_prior).toEqual({ training_rows: 60, trained: true });
    const row = output.transactions[0];
    expect(row).toMatchObject({
      status: "suggested",
      source: "personal_prior",
      proposed_category: { id: "cat-dining" },
      model_confidence: null,
      winning_probability: null,
      top_alternatives: [{ category: { id: "cat-grocery" } }],
      personal_prior: { ranking: [{ category: { id: "cat-dining" } }, { category: { id: "cat-grocery" } }] },
    });
    expect(row.personal_prior.ranking[0].probability).toBeGreaterThanOrEqual(Tool.PERSONAL_PRIOR_SUGGEST_PROBABILITY);
  });

  it("trains the personal prior from fewer than 50 rows when history spans two categories", async () => {
    const api = makeApi({
      candidates: [transaction("txn-1", { payee_id: "payee-new", payee_name: "Lumen Pantry Uptown", import_payee_name: null, import_payee_name_original: null })],
      history: priorHistory(10),
    });
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const output = await result({}, api);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(output.personal_prior).toEqual({ training_rows: 20, trained: true });
    expect(output.transactions[0]).toMatchObject({ status: "suggested", source: "personal_prior" });
  });

  it("does not let unseen name tokens invert an uneven personal prior", async () => {
    const uneven = [
      ...Array.from({ length: 100 }, (_value, index) => history(`large-${index}`, "cat-grocery", {
        payee_id: `payee-large-${index}`, payee_name: "Zephyr Depot", import_payee_name: null, import_payee_name_original: null,
      })),
      ...Array.from({ length: 5 }, (_value, index) => history(`small-${index}`, "cat-dining", {
        payee_id: `payee-small-${index}`, payee_name: "Lumen Pantry", import_payee_name: null, import_payee_name_original: null,
      })),
    ];
    const api = makeApi({
      candidates: [transaction("txn-1", { payee_id: "payee-unrelated", payee_name: "Unrelated Sportsgear", import_payee_name: null, import_payee_name_original: null })],
      history: uneven,
    });
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const output = await result({}, api);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(output.transactions[0]).toMatchObject({
      status: "suggested",
      source: "personal_prior",
      proposed_category: { id: "cat-grocery" },
    });
    expect(output.transactions[0].personal_prior.ranking[0].category.id).toBe("cat-grocery");
    expect(output.transactions[0].personal_prior.ranking[0].category.id).not.toBe("cat-dining");
    expect(output.transactions[0].personal_prior.ranking[0].probability).toBeGreaterThanOrEqual(
      Tool.PERSONAL_PRIOR_SUGGEST_PROBABILITY,
    );
  });

  it("ranks with the personal prior below its threshold and marks every model answer for review", async () => {
    const api = makeApi({
      candidates: [transaction("txn-1", {
        payee_id: "payee-unseen",
        payee_name: "Velvet Ledger",
        import_payee_name: null,
        import_payee_name_original: null,
      })],
      history: priorHistory(30),
    });
    const fetchMock = vi.fn().mockResolvedValue(choiceResponse({
      t00: answer("c001", 0.99, { c000: 0.005, c001: 0.99, leave_uncategorized: 0.005 }),
    }));
    vi.stubGlobal("fetch", fetchMock);

    const output = await result({}, api);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const row = output.transactions[0];
    expect(row).toMatchObject({
      status: "needs_review",
      source: "jev",
      proposed_category: { id: "cat-grocery" },
      model_confidence: 0.99,
    });
    expect(row.personal_prior.ranking).toHaveLength(2);
    expect(row.personal_prior.ranking[0].probability).toBeLessThan(Tool.PERSONAL_PRIOR_SUGGEST_PROBABILITY);
  });

  it("reports the pinned threshold that marks every category answer for review", async () => {
    expect(Tool.MODEL_THRESHOLDS[Tool.PINNED_MODEL]).toEqual({ needsReviewAtOrAbove: 0 });
    const api = makeApi({ candidates: [
      transaction("low", { payee_id: "payee-a", payee_name: "Nimbus Stationery" }),
      transaction("high", { payee_id: "payee-b", payee_name: "Nimbus Stationery Annex" }),
    ] });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(choiceResponse({
      t00: answer("c000", 0.49, { c000: 0.5, c001: 0.45, leave_uncategorized: 0.05 }),
      t01: answer("c000", 1, { c000: 1, c001: 0, leave_uncategorized: 0 }),
    })));

    const output = await result({}, api);

    expect(output.transactions.map((row: any) => [row.transaction_id, row.status])).toEqual([
      ["low", "needs_review"],
      ["high", "needs_review"],
    ]);
  });

  it("sends each category's most frequent payees to the model only when the setting is on", async () => {
    const candidate = transaction("txn-1", { payee_id: "payee-unseen", payee_name: "Velvet Ledger", import_payee_name: null, import_payee_name_original: null });
    const historyRows = [
      history("h-1", "cat-dining", { payee_id: "payee-p1", payee_name: "Lumen Pantry" }),
      history("h-2", "cat-dining", { payee_id: "payee-p1", payee_name: "Lumen Pantry" }),
      history("h-3", "cat-dining", { payee_id: "payee-p2", payee_name: "Nimbus Cafe" }),
      history("h-4", "cat-grocery", { payee_id: "payee-p3", payee_name: "Zephyr Depot" }),
      history("h-5", "cat-grocery", { payee_id: "payee-p4", payee_name: "Refund Desk", amount: 4000 }),
    ];
    const reply = () => choiceResponse({ t00: answer("c000", 0.9, { c000: 0.9, c001: 0.05, leave_uncategorized: 0.05 }) });

    const offFetch = vi.fn().mockImplementation(async () => reply());
    vi.stubGlobal("fetch", offFetch);
    const off = await result({}, makeApi({ candidates: [candidate], history: historyRows }));
    const offCategories = JSON.parse(offFetch.mock.calls[0][1].body).state.eligible_categories;
    expect(offCategories.every((entry: any) => !("typical_payees" in entry))).toBe(true);
    expect(off.typical_payees_sent).toBe(false);

    process.env.YNAB_AI_TYPICAL_PAYEES = "true";
    const onFetch = vi.fn().mockImplementation(async () => reply());
    vi.stubGlobal("fetch", onFetch);
    const on = await result({}, makeApi({ candidates: [candidate], history: historyRows }));
    // Alphabetical category keys make Dining Out c000 and Groceries c001; inflows are not counted.
    expect(JSON.parse(onFetch.mock.calls[0][1].body).state.eligible_categories).toEqual([
      { key: "c000", group: "Everyday", name: "Dining Out", typical_payees: ["Lumen Pantry", "Nimbus Cafe"] },
      { key: "c001", group: "Everyday", name: "Groceries", typical_payees: ["Zephyr Depot"] },
    ]);
    expect(on.typical_payees_sent).toBe(true);
    expect(Tool.isTypicalPayeesEnabled({ YNAB_AI_TYPICAL_PAYEES: "false" })).toBe(false);
  });

  it("returns a dry-run proposal, three alternatives, fingerprint, model, usage, and cost without leaking YNAB IDs to Jev", async () => {
    const categories = [
      category("cat-a", "Alpha"),
      category("cat-b", "Beta"),
      category("cat-c", "Gamma"),
      category("cat-d", "Delta"),
      category("cat-e", "Epsilon"),
    ];
    const api = makeApi({ groups: [group("group-everyday", "Everyday", categories)] });
    const fetchMock = vi.fn().mockResolvedValue(choiceResponse({
      t00: answer("c000", 0.75, {
        c000: 0.45,
        c001: 0.2,
        c002: 0.15,
        c003: 0.1,
        c004: 0.08,
        leave_uncategorized: 0.02,
      }),
    }, { input_tokens: 1234, output_tokens: 56 }));
    vi.stubGlobal("fetch", fetchMock);

    const output = await result({}, api);

    expect(output).toMatchObject({
      success: true,
      dry_run: true,
      requested_model: "jev-1.13.0",
      model: "jev-1.13.0",
      provider_calls: 1,
      thresholds: {
        provisional: true,
        model: "jev-1.13.0",
        suggested_at_or_above: null,
        needs_review_at_or_above: 0,
        personal_prior_suggested_at_or_above: 0.9,
      },
      typical_payees_sent: false,
      usage: { input_tokens: 1234, output_tokens: 56, projected_cost_usd: 0.000051828 },
    });
    expect(output.usage).not.toHaveProperty("input_cost_usd");
    expect(output.transactions[0]).toMatchObject({
      status: "needs_review",
      source: "jev",
      proposed_category: { id: "cat-a", name: "Alpha" },
      model_confidence: 0.75,
      winning_probability: 0.45,
    });
    expect(output.transactions[0].content_fingerprint).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(output.transactions[0].top_alternatives).toHaveLength(3);

    const [url, init] = fetchMock.mock.calls[0];
    const requestBody = String(init.body);
    expect(url).toBe("https://api.typesafe.ai/v1/systemone");
    expect(init.headers.authorization).toBe("Bearer typesafe-test-secret");
    expect(requestBody).not.toContain("account-uuid");
    expect(requestBody).not.toContain("payee-uuid");
    expect(requestBody).not.toContain("cat-a");
    expect(requestBody).not.toContain("typesafe-test-secret");
    expect(requestBody).not.toContain("balance");
    expect(requestBody).not.toContain("approved");
    expect(requestBody).toContain("MARKET #123");
  });

  it("rejects inconsistent Choice probability distributions per row", async () => {
    const api = makeApi({ candidates: [
      transaction("wrong-winner"),
      transaction("invalid-total", { payee_id: "other-payee" }),
    ] });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(choiceResponse({
      t00: answer("c000", 0.9, { c000: 0.1, c001: 0.8, leave_uncategorized: 0.1 }),
      t01: answer("c001", 0.9, { c000: 0.1, c001: 0.4, leave_uncategorized: 0.1 }),
    })));

    const output = await result({}, api);

    expect(output.transactions).toMatchObject([
      {
        transaction_id: "wrong-winner",
        status: "failed",
        error: "TypeSafe returned a missing or malformed Choice answer",
      },
      {
        transaction_id: "invalid-total",
        status: "failed",
        error: "TypeSafe returned a missing or malformed Choice answer",
      },
    ]);
  });

  it("turns a provider failure into failed rows while preserving prior rankings", async () => {
    const api = makeApi({
      candidates: [
        transaction("txn-1", { payee_id: "new-payee-1", payee_name: "Velvet Ledger" }),
        transaction("txn-2", { payee_id: "new-payee-2", payee_name: "Nimbus Stationery" }),
      ],
      history: priorHistory(10),
    });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("overloaded", { status: 529 })));

    const output = await result({}, api);

    expect(output.success).toBe(true);
    expect(output.transactions).toHaveLength(2);
    expect(output.transactions.every((row: any) => row.status === "failed")).toBe(true);
    expect(output.transactions.every((row: any) => row.personal_prior?.ranking.length === 2)).toBe(true);
    expect(output.transactions[0].error).toBe("TypeSafe request failed with HTTP 529");
    expect(output.provider_calls).toBe(1);
    expect(api.transactions).not.toHaveProperty("updateTransaction");
  });

  it("refuses an oversized provider request during the token and cost preflight", async () => {
    const hugeName = "long category context ".repeat(12_000);
    const api = makeApi({ groups: [group("large-text", "Large", [category("cat-huge", hugeName)])] });
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const output = await result({}, api);

    expect(output.success).toBe(true);
    expect(output.transactions[0]).toMatchObject({
      status: "failed",
      error: expect.stringContaining("preflight refused"),
    });
    expect(output.provider_calls).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses oversized Unicode context using its UTF-8 byte bound", async () => {
    const unicodeContext = "漢字😀".repeat(4_000);
    const api = makeApi({ candidates: [transaction("unicode", {
      payee_name: unicodeContext,
      memo: unicodeContext,
    })] });
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const output = await result({}, api);

    expect(output.transactions[0]).toMatchObject({
      transaction_id: "unicode",
      status: "failed",
      error: expect.stringContaining("preflight refused"),
    });
    expect(output.usage.estimated_input_tokens_before_calls).toBeGreaterThan(Tool.MAX_ESTIMATED_REQUEST_TOKENS);
    expect(output.provider_calls).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("summarizes deterministic skips and preserves zero spend metadata when a YNAB prerequisite fails", async () => {
    const api = makeApi({ candidates: [
      transaction("transfer", { transfer_account_id: "other-account" }),
      transaction("eligible"),
    ] });
    api.categories.getCategories.mockRejectedValue(new Error("categories unavailable"));
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const output = await result({}, api);

    expect(output).toMatchObject({
      success: true,
      requested_model: Tool.PINNED_MODEL,
      model: Tool.PINNED_MODEL,
      provider_calls: 0,
      usage: {
        input_tokens: 0,
        output_tokens: 0,
        projected_cost_usd: 0,
      },
    });
    expect(output.transactions).toMatchObject([{
      transaction_id: "eligible",
      status: "failed",
      history: { sample_size: 0, agreement: "not_applicable" },
      error: expect.stringContaining("categories unavailable"),
    }]);
    expect(output.skipped).toMatchObject({
      total_count: 1,
      skipped_transfer: { count: 1, transaction_ids: ["transfer"] },
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("summarizes skipped rows when no eligible categories are available", async () => {
    const api = makeApi({
      candidates: [
        transaction("transfer", { transfer_account_id: "other-account" }),
        transaction("eligible"),
      ],
      groups: [],
    });
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const output = await result({}, api);

    expect(output.success).toBe(true);
    expect(output.transactions).toMatchObject([{
      transaction_id: "eligible",
      status: "failed",
      error: "No visible writable categories are available in this budget.",
    }]);
    expect(output.skipped).toMatchObject({
      total_count: 1,
      skipped_transfer: { count: 1, transaction_ids: ["transfer"] },
    });
    expect(output.usage).toMatchObject({ input_tokens: 0, output_tokens: 0, projected_cost_usd: 0 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("applies the 255-option refusal only after local routing", async () => {
    const categories = Array.from({ length: 255 }, (_, index) => category(`cat-${index}`, `Category ${index}`));
    const api = makeApi({
      candidates: [
        transaction("transfer", { transfer_account_id: "other-account" }),
        transaction("history-answer"),
        transaction("model-bound", { payee_id: "new-payee", payee_name: "Velvet Ledger" }),
      ],
      history: [history("old-history", "cat-0")],
      groups: [group("large", "Large", categories)],
    });
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const output = await result({}, api);

    expect(output.success).toBe(true);
    expect(output.transactions).toMatchObject([
      {
        transaction_id: "history-answer",
        status: "suggested",
        source: "history_rule",
        proposed_category: { id: "cat-0" },
      },
      {
        transaction_id: "model-bound",
        status: "failed",
        error: expect.stringContaining("255 eligible categories plus leave_uncategorized"),
      },
    ]);
    expect(output.transactions[1].error).toContain("No categories were truncated");
    expect(output.skipped).toMatchObject({
      total_count: 1,
      skipped_transfer: { count: 1, transaction_ids: ["transfer"] },
    });
    expect(output).toMatchObject({
      requested_model: Tool.PINNED_MODEL,
      model: Tool.PINNED_MODEL,
      provider_calls: 0,
      usage: {
        input_tokens: 0,
        output_tokens: 0,
        projected_cost_usd: 0,
      },
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("fetches unapproved rows, drops categorized rows, and summarizes approval, reconciliation, and balance adjustments", async () => {
    const candidates = [
      transaction("approved", { approved: true }),
      transaction("reconciled", { cleared: "reconciled" }),
      transaction("starting-balance", { payee_name: "Starting Balance" }),
      transaction("manual-adjustment", { payee_name: "Manual Balance Adjustment" }),
      transaction("reconciliation-adjustment", { payee_name: "Reconciliation Balance Adjustment" }),
      transaction("categorized", { category_id: "cat-grocery" }),
      transaction("eligible"),
    ];
    const api = makeApi({ candidates });
    const fetchMock = vi.fn().mockResolvedValue(choiceResponse({
      t00: answer("leave_uncategorized", 0.9, { c000: 0.05, c001: 0.05, leave_uncategorized: 0.9 }),
    }));
    vi.stubGlobal("fetch", fetchMock);

    const output = await result({}, api);

    expect(api.transactions.getTransactions).toHaveBeenNthCalledWith(
      1,
      "budget-id",
      "1970-01-01",
      undefined,
      ynab.GetTransactionsTypeEnum.Unapproved,
    );
    expect(output.transaction_count).toBe(1);
    expect(output.eligible_transaction_count).toBe(1);
    expect(output.transactions).toEqual([
      expect.objectContaining({ transaction_id: "eligible", status: "left_uncategorized" }),
    ]);
    expect(output.skipped).toEqual({
      total_count: 5,
      skipped_approved: { count: 1, transaction_ids: ["approved"] },
      skipped_reconciled: { count: 1, transaction_ids: ["reconciled"] },
      skipped_balance_adjustment: {
        count: 3,
        transaction_ids: ["starting-balance", "manual-adjustment", "reconciliation-adjustment"],
      },
      skipped_transfer: { count: 0, transaction_ids: [] },
      skipped_inflow: { count: 0, transaction_ids: [] },
      skipped_split: { count: 0, transaction_ids: [] },
      skipped_already_categorized: { count: 0, transaction_ids: [] },
    });
    const request = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(request.state.transactions).toHaveLength(1);
  });

  it("returns the new skip reasons individually for explicit transaction IDs", async () => {
    const candidates = [
      transaction("approved", { approved: true }),
      transaction("reconciled", { cleared: "reconciled" }),
      transaction("starting-balance", { payee_name: "Starting Balance" }),
      transaction("manual-adjustment", { payee_name: "Manual Balance Adjustment" }),
      transaction("reconciliation-adjustment", { payee_name: "Reconciliation Balance Adjustment" }),
      transaction("eligible"),
    ];
    const api = makeApi({ candidates });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(choiceResponse({
      t00: answer("leave_uncategorized", 0.9, { c000: 0.05, c001: 0.05, leave_uncategorized: 0.9 }),
    })));

    const output = await result({ transactionIds: candidates.map((candidate) => candidate.id) }, api);

    expect(output.transactions.map((row: any) => [row.transaction_id, row.status])).toEqual([
      ["approved", "skipped_approved"],
      ["reconciled", "skipped_reconciled"],
      ["starting-balance", "skipped_balance_adjustment"],
      ["manual-adjustment", "skipped_balance_adjustment"],
      ["reconciliation-adjustment", "skipped_balance_adjustment"],
      ["eligible", "left_uncategorized"],
    ]);
    expect(output.skipped).toBeUndefined();
  });

  it("applies the default-mode limit after eligibility and summarizes all skipped rows", async () => {
    const transfers = Array.from({ length: 15 }, (_, index) =>
      transaction(`transfer-${index}`, { transfer_account_id: `account-${index}` })
    );
    const inflows = Array.from({ length: 10 }, (_, index) =>
      transaction(`inflow-${index}`, { amount: 1000 + index })
    );
    const eligible = Array.from({ length: 5 }, (_, index) =>
      transaction(`eligible-${index}`, { memo: `eligible memo ${index}` })
    );
    const api = makeApi({ candidates: [transaction("deleted", { deleted: true }), ...transfers, ...inflows, ...eligible] });
    const fetchMock = vi.fn().mockResolvedValue(choiceResponse({
      t00: answer("leave_uncategorized", 0.9, { c000: 0.05, c001: 0.05, leave_uncategorized: 0.9 }),
      t01: answer("leave_uncategorized", 0.9, { c000: 0.05, c001: 0.05, leave_uncategorized: 0.9 }),
      t02: answer("leave_uncategorized", 0.9, { c000: 0.05, c001: 0.05, leave_uncategorized: 0.9 }),
    }));
    vi.stubGlobal("fetch", fetchMock);

    const output = await result({ limit: 3 }, api);

    expect(output.transaction_count).toBe(3);
    expect(output.eligible_transaction_count).toBe(5);
    expect(output.transactions.map((row: any) => row.transaction_id)).toEqual([
      "eligible-0",
      "eligible-1",
      "eligible-2",
    ]);
    expect(output.skipped).toEqual({
      total_count: 25,
      skipped_approved: { count: 0, transaction_ids: [] },
      skipped_reconciled: { count: 0, transaction_ids: [] },
      skipped_balance_adjustment: { count: 0, transaction_ids: [] },
      skipped_transfer: {
        count: 15,
        transaction_ids: transfers.map((transaction) => transaction.id),
      },
      skipped_inflow: {
        count: 10,
        transaction_ids: inflows.map((transaction) => transaction.id),
      },
      skipped_split: { count: 0, transaction_ids: [] },
      skipped_already_categorized: { count: 0, transaction_ids: [] },
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const request = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(request.state.transactions).toHaveLength(3);
    expect(request.state.transactions.map((transaction: any) => transaction.memo)).toEqual([
      "eligible memo 0",
      "eligible memo 1",
      "eligible memo 2",
    ]);
  });

  it.each([
    ["an omitted transactionIds field", { limit: 1 }],
    ["a null transactionIds field", { transactionIds: null, limit: 1 }],
    ["an empty transactionIds array", { transactionIds: [], limit: 1 }],
  ])("fetches uncategorized transactions and honors limit for %s", async (_label, input) => {
    const api = makeApi({
      candidates: [transaction("first"), transaction("beyond-limit")],
    });
    const fetchMock = vi.fn().mockResolvedValue(choiceResponse({
      t00: answer("leave_uncategorized", 0.9, { c000: 0.05, c001: 0.05, leave_uncategorized: 0.9 }),
    }));
    vi.stubGlobal("fetch", fetchMock);

    const output = await result(input, api);

    expect(output.success).toBe(true);
    expect(output.transaction_count).toBe(1);
    expect(output.eligible_transaction_count).toBe(2);
    expect(output.transactions).toEqual([
      expect.objectContaining({ transaction_id: "first", status: "left_uncategorized" }),
    ]);
    expect(api.transactions.getTransactions).toHaveBeenNthCalledWith(
      1,
      "budget-id",
      "1970-01-01",
      undefined,
      ynab.GetTransactionsTypeEnum.Unapproved,
    );
    expect(api.transactions.getTransactionById).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("uses explicit transaction IDs instead of the uncategorized fetch", async () => {
    const api = makeApi();
    api.transactions.getTransactionById
      .mockResolvedValueOnce({ data: { transaction: transaction("ok") } })
      .mockRejectedValueOnce(new Error("not found"));
    // In explicit-ID mode the only getTransactions call is history.
    api.transactions.getTransactions = vi.fn().mockResolvedValue({ data: { transactions: [] } });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(choiceResponse({
      t00: answer("leave_uncategorized", 0.9, { c000: 0.05, c001: 0.05, leave_uncategorized: 0.9 }),
    })));

    const output = await result({ transactionIds: ["ok", "missing"] }, api);

    expect(output.transactions.map((row: any) => [row.transaction_id, row.status])).toEqual([
      ["ok", "left_uncategorized"],
      ["missing", "failed"],
    ]);
    expect(output.transactions[1].error).toContain("not found");
    expect(api.transactions.getTransactionById).toHaveBeenCalledTimes(2);
    expect(api.transactions.getTransactions.mock.calls).not.toContainEqual([
      "budget-id",
      "1970-01-01",
      undefined,
      ynab.GetTransactionsTypeEnum.Unapproved,
    ]);
  });
});
