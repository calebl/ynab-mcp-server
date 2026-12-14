# Public demo: the sample plan as a remote server

> **Not affiliated with YNAB.** This is an open-source project, not affiliated
> with, endorsed by or supported by YNAB. See the
> [notice](#not-affiliated-with-ynab) at the end of this page.

The public demo is a small Cloudflare Worker that serves this server's
[made-up sample plan](../README.md#try-it-with-sample-data-no-ynab-account)
to anyone, over streamable HTTP, with no sign-in. Someone can paste its
address into claude.ai as a custom connector, or into ChatGPT as a custom MCP
server on a plan that allows one, and ask "Review my month" a minute later,
with nothing installed and no YNAB account.

It is not a way to use your own budget. For that, run the server yourself
([Quick start](../README.md)) or deploy your own private Worker
([Deploy to Cloudflare](./deploy-to-cloudflare.md)).

## What it does and doesn't do

- It answers only from the made-up "Sample Plan (made-up data)". It never
  reads a YNAB token or any other setting, even one set on the Worker by
  mistake, and makes no outbound request at all.
- Every tool is listed. Read tools and the five check-ups (`monthly-review`,
  `overspending-check`, `subscription-audit`, `cash-flow-check`,
  `spending-trends`) work; tools that would change data say in their
  descriptions that they aren't available here, the instructions ask the
  assistant not to offer changes, and each refuses and says that nothing
  changed. AI categorization is left out.
- Every tool answer, and every check-up's request, ends with a note that the
  data is made up, and the server tells the assistant to say so too.
- It is a separate Worker, `ynab-mcp-demo`, with its own entry
  (`src/worker/demo/index.ts`) and config (`wrangler.demo.toml`). The
  **Deploy to Cloudflare** button, `DEPLOY.md` and `npm run deploy` deploy
  the real server, which still needs your YNAB token and a sign-in, and still
  refuses sample mode.

## Deploy it

You need Node.js 22, or 24 or newer, and a Cloudflare account; the free plan is
enough.

```bash
git clone https://github.com/calebl/ynab-mcp-server
cd ynab-mcp-server
npm ci
npx wrangler login        # opens Cloudflare in your browser
npm run deploy:demo
```

Wrangler prints the Worker's address, `https://ynab-mcp-demo.<your-subdomain>.workers.dev`.
On a new account it first asks you to pick the `<your-subdomain>` part.
Open that address in a browser to see the demo's page. The MCP address is the
same with `/mcp` at the end, and MCP clients can also use the page's address
itself: someone who pastes the link they clicked still connects.

To try it on your own computer first: `npm run dev:demo`, then connect an MCP
client to `http://localhost:8787/mcp` (or `http://localhost:8787/`).

## Add it to claude.ai

Open **Customize → Connectors**, then choose **Add custom connector** (under
**+ Add**). Paste the `/mcp` address as the URL, pick **No sign-in** if the
dialog asks for a sign-in method, and add it. Claude fills in a name; you can
change it to `YNAB demo (sample data)`. Then turn the connector on in a chat
and ask, for example, "Review my month", "Give me my 2026 year in review",
"Forecast my cash flow" or "Which subscriptions am I paying for?". Claude
asks before it uses each tool; the demo can only read the made-up plan.

Any claude.ai plan can add it, but a free account can have only one custom
connector, and on Team and Enterprise plans only an Owner can add one.
Opened in a browser, the `/mcp` address shows the demo's page rather than an
MCP error. The page's own address works as the connector URL too: an MCP
request there (a POST, a DELETE, or a GET asking for an event stream) gets the
same answer as at `/mcp`, with the same limits, while a browser, a link
preview or a plain `curl` still gets the page.

## Add it to ChatGPT

Who can: OpenAI's help center
([Connecting custom MCP servers in ChatGPT](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt))
says custom MCP servers can be added on ChatGPT Pro (with read/fetch
permissions), Business and Enterprise/Edu, on the web only. In a Business
workspace only admins and owners can add one; in Enterprise/Edu, admins grant
the permission. On Free, Go or Plus, point people to the local sample mode,
`npx -y ynab-mcp-server --sample`
([how](../README.md#try-it-with-sample-data-no-ynab-account)), or to claude.ai.

OpenAI's guide, [Add custom MCP server](https://developers.openai.com/api/docs/guides/developer-mode),
describes this for ChatGPT on the web:

1. Open [ChatGPT Plugins](https://chatgpt.com/plugins), press the plus
   button, then **Add custom MCP server**.
2. Enter a name, such as `YNAB demo (sample data)`, and paste the `/mcp`
   address as the **Server URL**.
3. For authentication, choose **No authentication**. Read the risk warning,
   select **I understand and want to continue**, then **Create as a plugin**,
   and install the plugin.
4. In a new chat, type `@`, pick the plugin, and ask, for example, "Review
   my month" or "Which subscriptions am I paying for?".

What the demo does for ChatGPT, by OpenAI's guide:

- It speaks streamable HTTP at `/mcp`, one of the two transports the guide
  lists, and needs no sign-in, so **No authentication** fits.
- ChatGPT treats a tool as a write action, and asks you to confirm it, unless
  the tool is marked `readOnlyHint`. Every demo tool is marked read-only: the
  write tools only refuse, so nothing in the demo changes anything.
- The guide asks that the first 512 characters of a server's instructions
  stand on their own. The demo's first lines say, within those 512
  characters, that it is ynab-mcp-server's demo and not YNAB's own server,
  that the data is made up, and that it can't change anything.
- The guide says custom MCP servers don't need the `search` and `fetch`
  tools. OpenAI asks for those for deep research and company knowledge
  ([Building MCP servers](https://developers.openai.com/api/docs/mcp)); the
  demo doesn't offer them, so it is for chats, not deep research.

Which plans can add custom MCP servers is OpenAI's to say, and it changes;
check its help center before you point people here. Adding the demo wasn't tried
with a real ChatGPT account: the steps above come from OpenAI's guide, and a
local copy of the demo was checked against what it asks.

## Cost and limits

The demo uses nothing that Cloudflare bills on the free plan: no KV, D1,
Durable Objects, cron or logs, only Worker requests and a rate-limit binding.
Cloudflare's free plan allows 100,000 requests a day, reset at midnight UTC;
past that, the Worker stops running until the reset. Cloudflare documents
error 1027 for this, and a setting per route; it doesn't say what a
`workers.dev` address does, so expect 1027 there too (likely, not checked). A
conversation takes about 7 to 10 requests: connecting (three), listing the
tools and the check-ups (two), fetching a check-up (one), then one for each
tool the assistant calls. The allowance is counted per Cloudflare account, so
if your own server runs on yours, deploy the demo to a free account of its
own: a flood on the demo then can't take your server down for the day.

- **Request size:** a body is cut off as soon as it passes 64 KiB, one
  JSON-RPC message per request (no batches), and tool input is capped at
  1,000 nested elements.
- **Rate limit:** each client address gets 300 requests a minute, counted
  separately in each Cloudflare location (`DEMO_RATE_LIMITER` in
  `wrangler.demo.toml`). claude.ai connects from Anthropic's servers, and
  ChatGPT from OpenAI's, so many of their users share an address; keep the
  limit generous, and lower it only
  if one address abuses the demo. If your account can't create the binding,
  delete the `[[ratelimits]]` block: the demo runs without it. The limit runs
  inside the Worker, so a refused request still counts toward the daily
  allowance, and a client with many addresses gets past it. Against a
  determined flood, a Cloudflare rate-limiting rule on your own domain stops
  requests before the Worker runs; on `workers.dev`, the daily cap is the
  backstop.
- **Keep it on a free account.** On Workers Paid there is no daily cap, so a
  flood would be billed. Deploy the demo to a free account of its own if your
  main account is paid.
- **CPU:** the free plan allows 10 ms of CPU per request, with some leeway
  for a Worker that goes over now and then. Each Worker instance builds the
  tools' schemas once, when Cloudflare loads it, and keeps the day's answers,
  so once it is warm every request takes 1 to 2 ms under Node (tools/list,
  the largest answer, under 5 ms). The first requests a new instance serves
  still compile code and build the day's sample plan, about 13 to 40 ms under
  Node, and can go over; if Cloudflare refuses one, it answers with error
  1102 for that request only. After deploying, and on launch day, check the
  Worker's **Metrics** in the Cloudflare dashboard: errors such as "Exceeded
  CPU Time Limits", and the CPU time chart.

## Take it down

```bash
npx wrangler delete --name ynab-mcp-demo
```

(Name the demo, as here, or pass `-c wrangler.demo.toml`: a bare
`npx wrangler delete` reads `wrangler.toml`, which is your own server.)

or, in the Cloudflare dashboard, **Workers & Pages → ynab-mcp-demo →
Settings → Delete**. Anyone who added the address as a connector then gets an
error; nothing else is affected.

## Not affiliated with YNAB

This project is not affiliated, associated, or in any way officially connected
with YNAB or any of its subsidiaries or affiliates. The official YNAB website
is at [https://www.ynab.com](https://www.ynab.com). The names YNAB and You
Need A Budget, as well as related names, tradenames, marks, trademarks,
emblems, and images are registered trademarks of YNAB.
