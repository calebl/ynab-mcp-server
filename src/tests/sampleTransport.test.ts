import { afterEach, describe, expect, it, vi } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

import { registerAll } from "../registry.js";
import { SAMPLE_NOTICE } from "../sample/notice.js";
import { SAMPLE_TOKEN, SampleYnabApi } from "../sample/sampleApi.js";
import { SAMPLE_PLAN_ID } from "../sample/constants.js";
import { addSampleNoticeToToolErrors, withNoticeOnToolError } from "../sample/transport.js";

/** A sample-mode server behind the wrapped transport, and a client connected to it in memory. */
async function connect() {
  vi.stubEnv("YNAB_PLAN_ID", SAMPLE_PLAN_ID);
  vi.stubEnv("YNAB_API_TOKEN", SAMPLE_TOKEN);
  const server = new McpServer({ name: "ynab-mcp-server", version: "test" });
  registerAll(server, new SampleYnabApi(), { sampleData: true });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(addSampleNoticeToToolErrors(serverTransport));
  const client = new Client({ name: "test", version: "1" });
  await client.connect(clientTransport);
  return client;
}

const texts = (result: any): string[] => result.content.map((item: { text: string }) => item.text);

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("sample mode over the wire", () => {
  it("adds the notice to an input error the SDK gives before the tool runs", async () => {
    const client = await connect();
    const result = await client.callTool({ name: "ynab_create_transaction", arguments: { amount: "not a number" } });
    expect(result.isError).toBe(true);
    expect(texts(result)[0]).toMatch(/Input validation error/);
    expect(texts(result).at(-1)).toBe(SAMPLE_NOTICE);
  });

  it("adds it to an unknown tool's error too", async () => {
    const client = await connect();
    const result = await client.callTool({ name: "ynab_no_such_tool", arguments: {} });
    expect(result.isError).toBe(true);
    expect(texts(result).at(-1)).toBe(SAMPLE_NOTICE);
  });

  it("gives a tool's own reply the notice once, not twice", async () => {
    const client = await connect();
    const plans = await client.callTool({ name: "ynab_list_plans", arguments: {} });
    expect(texts(plans).filter((text) => text === SAMPLE_NOTICE)).toHaveLength(1);
    const refusal = await client.callTool({ name: "ynab_delete_transaction", arguments: { transactionId: "t1" } });
    expect(refusal.isError).toBe(true);
    expect(texts(refusal).filter((text) => text === SAMPLE_NOTICE)).toHaveLength(1);
  });

  it("leaves every other message as it is", () => {
    const list = { jsonrpc: "2.0" as const, id: 1, result: { tools: [] } };
    const ok = { jsonrpc: "2.0" as const, id: 2, result: { content: [{ type: "text", text: "fine" }] } };
    const request = { jsonrpc: "2.0" as const, id: 3, method: "ping" };
    expect(withNoticeOnToolError(list)).toBe(list);
    expect(withNoticeOnToolError(ok)).toBe(ok);
    expect(withNoticeOnToolError(request)).toBe(request);
  });
});
