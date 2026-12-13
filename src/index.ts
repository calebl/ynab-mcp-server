#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import * as ynab from "ynab";

import { isReadOnly, registerAll } from "./registry.js";
import { registerPrompts } from "./prompts.js";
import { isSampleMode, MISSING_TOKEN_MESSAGE, SAMPLE_INSTRUCTIONS } from "./sample/notice.js";
import { SAMPLE_TOKEN, SampleYnabApi } from "./sample/sampleApi.js";
import { SAMPLE_PLAN_ID } from "./sample/constants.js";
import { addSampleNoticeToToolErrors } from "./sample/transport.js";

// Sample mode (--sample or YNAB_SAMPLE_DATA=true) answers from a made-up plan:
// no token is needed, one that is set is ignored, and YNAB is never called.
const sampleData = isSampleMode();
if (sampleData) {
  // Tools fall back to YNAB_PLAN_ID; point it at the sample plan, whatever was configured.
  process.env.YNAB_PLAN_ID = SAMPLE_PLAN_ID;
  // A real token is dropped, and a placeholder satisfies tools that check one is set.
  process.env.YNAB_API_TOKEN = SAMPLE_TOKEN;
}

const server = new McpServer(
  {
    name: "ynab-mcp-server",
    version: "0.13.0",
  },
  sampleData ? { instructions: SAMPLE_INSTRUCTIONS } : undefined,
);

// Initialize YNAB API
const api = sampleData ? new SampleYnabApi() : new ynab.API(process.env.YNAB_API_TOKEN || "");

// Sample mode lists the write tools too, so people trying it can see what the
// server offers; each one refuses (see registerTools), and YNAB_READ_ONLY is moot.
const readOnly = !sampleData && isReadOnly(process.env.YNAB_READ_ONLY);
// With no token every tool would fail; each says so and points to --sample instead of calling YNAB.
const missingToken = !sampleData && !process.env.YNAB_API_TOKEN?.trim();
registerAll(server, api, { readOnly, sampleData, missingTokenError: missingToken ? MISSING_TOKEN_MESSAGE : undefined });
registerPrompts(server);

// Start the server
async function main() {
  const stdio = new StdioServerTransport();
  // In sample mode, errors the SDK gives before a tool runs (malformed inputs) say the data is made up too.
  const transport = sampleData ? addSampleNoticeToToolErrors(stdio) : stdio;
  await server.connect(transport);

  if (sampleData) {
    console.error("YNAB MCP server running on stdio with made-up sample data (no YNAB account used; read-only)");
  } else {
    console.error(`YNAB MCP server running on stdio${readOnly ? " (read-only)" : ""}`);
    if (missingToken) console.error(MISSING_TOKEN_MESSAGE);
  }
}

main().catch(console.error);
