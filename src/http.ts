#!/usr/bin/env node
import { createRequire } from "node:module";
import * as ynab from "ynab";

import { createHttpServer, isLoopbackAddress } from "./httpServer.js";
import { isReadOnly } from "./registry.js";
import { isSampleMode, TOKEN_HOW_TO } from "./sample/notice.js";
import { showStarLine, STAR_LINE } from "./starLine.js";

const { version } = createRequire(import.meta.url)("../package.json") as { version: string };

// Sample mode is the stdio server's alone; don't let a request for it serve a real budget here.
if (isSampleMode()) {
  console.error("Sample mode (--sample or YNAB_SAMPLE_DATA) is only for the stdio server, ynab-mcp-server; refusing to start");
  process.exit(1);
}

const token = process.env.YNAB_API_TOKEN;
if (!token) {
  console.error(
    "YNAB_API_TOKEN is not set; refusing to start. " +
      `Set it to a YNAB Personal Access Token (${TOKEN_HOW_TO}). ` +
      "To try it without a YNAB account, run the stdio server on made-up sample data instead: npx -y ynab-mcp-server --sample"
  );
  process.exit(1);
}

// Namespaced rather than HOST: some shells (tcsh) export HOST as the machine's
// hostname, which would silently move the bind off loopback.
const host = process.env.YNAB_MCP_HOST || "127.0.0.1";
const port = Number(process.env.PORT || 3000);
const readOnly = isReadOnly(process.env.YNAB_READ_ONLY);
const list = (value: string | undefined) =>
  (value ?? "")
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);

let server: ReturnType<typeof createHttpServer>;
try {
  server = createHttpServer({
    api: new ynab.API(token),
    readOnly,
    version,
    allowedOrigins: list(process.env.YNAB_MCP_ALLOWED_ORIGINS),
    allowedHosts: list(process.env.YNAB_MCP_ALLOWED_HOSTS),
  });
} catch (error) {
  console.error(`${error instanceof Error ? error.message : error}; refusing to start`);
  process.exit(1);
}

server.listen(port, host, () => {
  console.error(`YNAB MCP server on http://${host}:${port}/mcp${readOnly ? " (read-only)" : ""}`);
  if (!isLoopbackAddress(host) && !readOnly) {
    console.error(
      `Warning: listening on ${host} with write tools enabled and no authentication. ` +
        "Anyone who can reach this port can change your YNAB plan. Keep it on a private network " +
        "or behind an authenticating proxy, or unset YNAB_READ_ONLY to serve read-only."
    );
  } else if (showStarLine()) {
    // Once per start, on stderr; left out after the warning above, so the warning stands alone.
    console.error(STAR_LINE);
  }
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
