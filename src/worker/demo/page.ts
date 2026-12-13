import { SAMPLE_PLAN_NAME } from "../../sample/constants.js";
import { NOT_AFFILIATED, REPOSITORY_URL } from "./server.js";

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
}

/** The demo's home page: what it is, the address to paste, and the not-affiliated notice. No script, no outside assets. */
export function demoHomePage(mcpUrl: string): string {
  const url = escapeHtml(mcpUrl);
  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>ynab-mcp-server public demo (made-up data)</title>
<style>
body{font:16px/1.5 system-ui,sans-serif;max-width:40rem;margin:2rem auto;padding:0 1rem;color:#1d1d1f}
code{background:#f2f2f2;padding:.15rem .35rem;border-radius:4px;word-break:break-all}
.note{border-left:4px solid #d08700;padding:.25rem .75rem;background:#fff8e6}
small{color:#555}
</style>
<h1>ynab-mcp-server: public demo</h1>
<p class="note">Everything here is <strong>made-up sample data</strong> ("${escapeHtml(SAMPLE_PLAN_NAME)}"). It is not anyone's real budget, nothing comes from YNAB, and nothing can be changed. There is no sign-in and nothing to install.</p>
<h2>Try it in Claude</h2>
<ol>
<li>In claude.ai, open <strong>Settings → Connectors → Add custom connector</strong>.</li>
<li>Paste this address and add it: <code>${url}</code></li>
<li>In a new chat, turn the connector on and ask, for example, "Review my month" or "Which subscriptions am I paying for?"</li>
</ol>
<p>Other MCP clients can connect to the same address over streamable HTTP.</p>
<h2>Use it on your own budget</h2>
<p>Run ynab-mcp-server yourself with your own YNAB token, locally with <code>npx -y ynab-mcp-server</code> or as your own private server. See <a href="${escapeHtml(REPOSITORY_URL)}">${escapeHtml(REPOSITORY_URL)}</a>.</p>
<p><small>${escapeHtml(NOT_AFFILIATED)} The official YNAB website is <a href="https://www.ynab.com">www.ynab.com</a>.</small></p>
</html>
`;
}
