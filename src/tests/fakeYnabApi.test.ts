import { describe, expect, it } from "vitest";
import { fakeApis, PLAN_ID, txn } from "./stubs/ynab-api.js";

/** The fake YNAB API should filter every transaction source the same way, as YNAB does. */
describe("fakeApis transaction reads", () => {
  const read = async (apis: ReturnType<typeof fakeApis>, query: string) => {
    const response = await apis.fetch(`https://api.ynab.com/v1/plans/${PLAN_ID}/transactions?${query}`);
    const body = (await response.json()) as {
      data: { transactions: Array<{ id: string }>; server_knowledge: number };
    };
    return { ids: body.data.transactions.map((transaction) => transaction.id), knowledge: body.data.server_knowledge };
  };

  const rows = () => [
    txn({ id: "old-unapproved", date: "2025-01-05", approved: false, category_id: "c-dining" }),
    txn({ id: "new-unapproved", date: "2026-10-01", approved: false, category_id: "c-dining" }),
    txn({ id: "new-uncategorized", date: "2026-10-02", approved: true, category_id: null }),
  ];

  it("applies since_date and type to a delta prepared for the cursor, keeping its server_knowledge", async () => {
    const apis = fakeApis({
      serverKnowledge: 100,
      deltasByKnowledge: { "50": { transactions: rows(), serverKnowledge: 75 } },
    });

    expect(await read(apis, "last_knowledge_of_server=50")).toEqual({
      ids: ["old-unapproved", "new-unapproved", "new-uncategorized"],
      knowledge: 75,
    });
    expect(await read(apis, "since_date=2026-01-01&last_knowledge_of_server=50")).toEqual({
      ids: ["new-unapproved", "new-uncategorized"],
      knowledge: 75,
    });
    expect(await read(apis, "type=unapproved&last_knowledge_of_server=50")).toEqual({
      ids: ["old-unapproved", "new-unapproved"],
      knowledge: 75,
    });
    expect(await read(apis, "type=uncategorized&last_knowledge_of_server=50")).toEqual({
      ids: ["new-uncategorized"],
      knowledge: 75,
    });
  });

  it("applies the default one-year window to a prepared delta just as it does to state.delta", async () => {
    const apis = fakeApis({
      serverKnowledge: 100,
      defaultSinceDate: "2025-10-18",
      delta: rows(),
      deltasByKnowledge: { "50": { transactions: rows(), serverKnowledge: 75 } },
    });

    expect(await read(apis, "last_knowledge_of_server=50")).toEqual({
      ids: ["new-unapproved", "new-uncategorized"],
      knowledge: 75,
    });
    expect(await read(apis, "last_knowledge_of_server=60")).toEqual({
      ids: ["new-unapproved", "new-uncategorized"],
      knowledge: 100,
    });
    expect(await read(apis, "since_date=1970-01-01&last_knowledge_of_server=50")).toEqual({
      ids: ["old-unapproved", "new-unapproved", "new-uncategorized"],
      knowledge: 75,
    });
  });
});
