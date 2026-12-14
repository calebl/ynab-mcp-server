import { SAMPLE_PLAN_NAME } from "../../sample/constants.js";
import { defaultYear } from "../../tools/yearInReview.js";
import { NOT_AFFILIATED, REPOSITORY_URL } from "./server.js";

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
}

/**
 * The demo's home page: what it is, the address to paste, and the
 * not-affiliated notice. No script, no outside assets, no tracking.
 * The year it suggests for a year in review is the one the tool reviews by
 * default (last year during January).
 */
export function demoHomePage(mcpUrl: string, today: Date = new Date()): string {
  const url = escapeHtml(mcpUrl);
  const year = defaultYear(today.toISOString().slice(0, 10));
  const repo = escapeHtml(REPOSITORY_URL);
  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>ynab-mcp-server public demo (made-up data)</title>
<style>
body{font:16px/1.5 system-ui,sans-serif;max-width:40rem;margin:2rem auto;padding:0 1rem;color:#1d1d1f}
code{background:#f2f2f2;padding:.15rem .35rem;border-radius:4px;word-break:break-all}
.note{border-left:4px solid #d08700;padding:.25rem .75rem;background:#fff8e6}
.address{display:block;margin:.5rem 0;padding:.75rem 1rem;font:1.1rem/1.4 ui-monospace,monospace;background:#f2f2f2;border:2px solid #c8c8c8;border-radius:8px;overflow-wrap:anywhere;-webkit-user-select:all;user-select:all}
small{color:#555}
</style>
<h1>ynab-mcp-server: public demo</h1>
<p>ynab-mcp-server is an open-source MCP server that lets Claude, ChatGPT or a model on your own computer read and report on your YNAB budget. It is not YNAB's own server. The code is on GitHub: <a href="${repo}">${repo}</a>. If it helps you, a star there helps other people find it.</p>
<p class="note">Everything here is <strong>made-up sample data</strong> ("${escapeHtml(SAMPLE_PLAN_NAME)}"). It is not anyone's real budget, nothing comes from YNAB, and nothing can be changed. There is no sign-in and nothing to install.</p>
<h2>Try it in Claude</h2>
<ol>
<li>In claude.ai, open <strong>Customize → Connectors</strong>, then choose <strong>Add custom connector</strong> (under <strong>+ Add</strong>).</li>
<li>Paste this address as the URL, pick <strong>No sign-in</strong> if it asks, and add it:<span class="address">${url}</span></li>
<li>In a new chat, turn the connector on and ask, for example, "Review my month", "Give me my ${year} year in review", "Forecast my cash flow" or "Which subscriptions am I paying for?"</li>
</ol>
<p>Claude asks before it uses each tool. This demo can only read the made-up plan: it can't change anything.</p>
<p>Any claude.ai plan can add it; a free account can have one custom connector. On a Team or Enterprise plan, only an Owner can add custom connectors.</p>
<h2>Try it in ChatGPT</h2>
<p>OpenAI's help center says custom MCP servers can be added on ChatGPT Pro (read/fetch only), Business and Enterprise/Edu, on the web only. In a Business workspace only admins and owners can add one; in Enterprise/Edu, admins choose who can. On Free, Go or Plus, use the Claude steps above, or run the same made-up plan on your computer with <code>npx -y ynab-mcp-server --sample</code> (<a href="${repo}#try-it-with-sample-data-no-ynab-account">how</a>).</p>
<ol>
<li>In ChatGPT on the web, open <strong>Plugins</strong> (chatgpt.com/plugins), press the plus button, then <strong>Add custom MCP server</strong>.</li>
<li>Name it, for example "YNAB demo (sample data)", and paste the address above as the <strong>Server URL</strong>.</li>
<li>Choose <strong>No authentication</strong>, read the warning, select <strong>I understand and want to continue</strong>, then <strong>Create as a plugin</strong>, and install it.</li>
<li>In a new chat, type <strong>@</strong>, pick the plugin, and ask one of the questions above.</li>
</ol>
<p>ChatGPT asks you to confirm only tools that aren't marked read-only. Every tool here is marked read-only, since none can change anything.</p>
<p>Other MCP clients can connect to the same address over streamable HTTP.</p>
<h2>Use it on your own budget</h2>
<p>Run ynab-mcp-server yourself with your own YNAB token, locally with <code>npx -y ynab-mcp-server</code> or as your own private server. See <a href="${repo}">${repo}</a>.</p>
<p><small>${escapeHtml(NOT_AFFILIATED)} The official YNAB website is <a href="https://www.ynab.com">www.ynab.com</a>.</small></p>
</html>
`;
}
