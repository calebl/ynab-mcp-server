# Use YNAB with ChatGPT or Gemini

This page shows how to ask ChatGPT or Gemini about your [YNAB](https://www.ynab.com)
budget with **ynab-mcp-server**, an open-source [MCP](https://modelcontextprotocol.io)
server you run yourself. It also explains when YNAB's own hosted MCP server is
the better choice. For Claude and other assistants, see
[How to use YNAB with Claude, ChatGPT, Gemini or another AI assistant](./ynab-with-ai.md).

> **Not YNAB's server.** ynab-mcp-server is a community project. It is not
> affiliated with, endorsed by or supported by YNAB. See the
> [notice](#not-affiliated-with-ynab) at the end of this page.

Checked on 13 December 2026 against this repository's code and OpenAI's,
Google's and YNAB's own documentation. ChatGPT and Gemini rename their menus
often. If a label below doesn't match your screen, look for "custom MCP
server", "custom app" or "MCP servers". [What wasn't tried end to end](#what-this-page-was-checked-against)
is listed at the bottom.

## Which one should you use?

YNAB runs its own hosted MCP server
([YNAB's help page](https://support.ynab.com/en_us/mcp-S1wvNaXAMe)). You sign
in with your YNAB account, with nothing for you to host, and
[YNAB's API documentation](https://api.ynab.com/#mcp-tools) lists Claude (with
Claude Code), ChatGPT (with Codex) and Gemini (with Antigravity) as the apps it
supports.

**Pick YNAB's own server if** you want the quickest setup in ChatGPT or Gemini
on the web or your phone. You sign in with YNAB, there is no token to create
and nothing to host, and you choose read-only or read-and-write when you
connect.

**Pick this one if** you want any of these:

- **It runs on your own computer.** In the Antigravity app or CLI, Gemini CLI,
  Codex or the ChatGPT desktop app, it runs as a local program started with
  `npx`. Your YNAB token stays in your settings file and goes only to YNAB's
  API, never to the model. For ChatGPT or Gemini on the web, you run your own
  copy on your own Cloudflare account instead.
- **Read-only unless you switch writes on.** The 15 tools that change your plan
  aren't even offered to the assistant until you set `YNAB_READ_ONLY=false`.
  Every tool is marked read-only or not, and ChatGPT and Gemini say they ask
  you before a tool that changes something runs.
- **Reports.** Spending by category or payee with month-by-month trends, cash
  flow, a balance forecast from your scheduled transactions, detection of
  subscriptions and bills, and a year in review (through `npx`, from release
  0.13.0). YNAB's tool list for its own server
  ([api.ynab.com](https://api.ynab.com/#mcp-tools), read 14 December 2026) can list and
  edit scheduled transactions and gives income and activity month by month and
  per-payee totals, but doesn't list a balance forecast or a recurring-charge
  finder ([both on sample figures](./balance-forecast-and-recurring-charges.md)).
- **Open source.** MIT licensed. You can read every line it runs, and change it.

Either way, what the assistant reads about your budget goes to OpenAI or
Google as part of your chat, under their privacy terms. Running the server
yourself keeps your token and the connection in your hands. It doesn't keep
your budget out of the chat.

## Pick your path

| You use | How it connects | Steps |
| --- | --- | --- |
| ChatGPT on the web (Pro, Business, Enterprise/Edu), to try it first | The demo, on your own free Cloudflare account, made-up data, no YNAB account | [4](#try-it-in-chatgpt-on-sample-data) |
| Antigravity CLI, app or IDE | Local, on your computer | [2](#antigravity-cli-app-or-ide) |
| Gemini CLI | Local, on your computer | [2](#gemini-cli) |
| ChatGPT desktop app (its MCP servers setting) or Codex CLI | Local, on your computer | [2](#chatgpt-desktop-app-or-codex) |
| ChatGPT on the web | Your own server on Cloudflare | [3, after the deploy](#chatgpt-on-the-web) |
| Gemini on the web or phone | Your own server on Cloudflare | [3, after the deploy](#gemini-on-the-web-and-phone) |

Every path needs a YNAB **Personal Access Token**: in YNAB, open **Account
Settings → Developer Settings → New Token**, and copy it. The local paths also
need [Node.js](https://nodejs.org) 22 or 24+.

No YNAB account? In any local path below, add `--sample` to the args (for
example `npx -y ynab-mcp-server --sample`) and leave the token out: the server
answers from a made-up sample plan. On a ChatGPT plan that can add custom
MCP servers, you can [deploy the demo](#try-it-in-chatgpt-on-sample-data)
and try the same made-up plan on the web; with your own budget, the web paths need
your own account.

## Gemini

Google replaced Gemini CLI with Antigravity CLI for unpaid and Google One users
on 18 June 2026 ([Gemini CLI docs](https://geminicli.com/docs/tools/mcp-server/)).
If that's you, use Antigravity. Google says Gemini CLI still serves paid Gemini
API keys and Gemini Code Assist licenses.

### Antigravity (CLI, app or IDE)

1. Add the server to Antigravity's global MCP file,
   `~/.gemini/config/mcp_config.json`, which applies to all your projects:

   ```json
   {
     "mcpServers": {
       "ynab": {
         "command": "npx",
         "args": ["-y", "ynab-mcp-server"],
         "env": { "YNAB_API_TOKEN": "your-token" }
       }
     }
   }
   ```

   Or, in one line from a terminal:

   ```sh
   agy mcp add -e YNAB_API_TOKEN=your-token ynab -- npx -y ynab-mcp-server
   ```

   In the IDE the file is also under **… → MCP Servers → Manage MCP Servers →
   View raw config**; in the app, **Customizations → Installed → MCP Servers →
   Add MCP Server**. If you already set this server up in Claude Code, Codex,
   Cursor or Gemini CLI, Antigravity's first-run setup offers to bring your MCP
   servers over ("Bring over my setup from other Agentic Developer Tools").
2. Type `/mcp` in Antigravity CLI to open its MCP manager and see the server,
   then ask *"What are my YNAB plans?"*

Antigravity asks before it runs an MCP tool, unless you change that
([Antigravity MCP docs](https://antigravity.google/docs/mcp/)).

### Gemini CLI

1. Add the server to `~/.gemini/settings.json` (or `.gemini/settings.json` in
   one project):

   ```json
   {
     "mcpServers": {
       "ynab": {
         "command": "npx",
         "args": ["-y", "ynab-mcp-server"],
         "env": { "YNAB_API_TOKEN": "your-token" }
       }
     }
   }
   ```

   To keep the token out of the file, write `"$YNAB_API_TOKEN"` as the value and
   set that variable in your shell. It has to be named in `env` like this:
   Gemini CLI doesn't pass variables whose names contain `TOKEN` on from your
   shell by itself.

   Or use `gemini mcp add -s user -e YNAB_API_TOKEN=your-token ynab -- npx -y ynab-mcp-server`.
   Without `-s user` it is saved for the current folder only.
2. Start `gemini`, type `/mcp` to see the server and its tools, then ask
   *"What are my YNAB plans?"* If you have Gemini CLI's trusted folders turned
   on, local servers connect only in a trusted folder: trust it when Gemini
   CLI asks, or with `/permissions`.

Gemini CLI asks before each tool call unless you set `"trust": true` for the
server. The ready-made check-ups (monthly review, overspending check,
subscription audit, cash-flow check, spending trends) appear as slash commands
in Gemini CLI, from release 0.13.0.

### Gemini on the web and phone

Google's Gemini app takes custom MCP servers as **custom apps**, on the web only,
and they then work in the Gemini mobile app too. Google lists these
requirements: 18 or over, in the US, a personal Google account (not work or
school), Gemini History on, and English
([Google's help page](https://support.google.com/gemini/answer/17209137)).

The Gemini app can't start a program on your computer, so it needs your own
copy of the server online. Do [Put your own server online](#put-your-own-server-online)
first, then:

1. Let Gemini sign in. Google doesn't publish the address its custom apps
   receive sign-in at, so in your copy's `wrangler.toml` set
   `ALLOWED_REDIRECT_URIS = ""` and commit. Your server then lets any client ask,
   and shows you an approval page naming the address before anything is
   granted. (Google's developer guide lists addresses on
   `oauth-redirect.googleusercontent.com` for apps published on its platform;
   that custom apps use the same wasn't confirmed.)
2. At [gemini.google.com](https://gemini.google.com), open **Settings →
   Connected Apps** (or **Personal Intelligence → Connected Apps**) → **Add a
   custom app**, paste your connector address (it ends in `/mcp`), and click
   **Next**. Leave **Advanced features** empty: your server registers Gemini by
   itself.
3. On your server's approval page, check that the address is on a Google
   domain, press **Approve**, and sign in with GitHub. Then ask about your
   budget.

Afterwards you can close the list again, so only the clients you list (and
programs on your own computer) can ask. Step 1 emptied it, so put back
claude.ai's two addresses, add the one the approval page showed, and add
ChatGPT's if you use it too:

```toml
ALLOWED_REDIRECT_URIS = "https://claude.ai/api/mcp/auth_callback,https://claude.com/api/mcp/auth_callback,<the address the approval page showed>"
```

Google says Gemini asks you to confirm any write action.

Google's guide for apps published to Gemini asks servers to keep the same
refresh token when Gemini renews its sign-in. This server issues a new one
each time, but keeps accepting the old one until the new one is used, so
Gemini should stay connected either way. That wasn't tried with a real Gemini
account: if Gemini stops reaching YNAB, remove the app under **Connected
Apps** and add it again.

## ChatGPT

### Try it in ChatGPT on sample data

This project's demo Worker serves this server's made-up sample plan, with no
sign-in and no YNAB account. You deploy your own copy, on a free Cloudflare
account ([how](./public-demo.md#deploy-it)). It is this open-source project's
demo, not YNAB's own server, and it can only read the made-up plan.

Who can take this path: OpenAI's help center
([Connecting custom MCP servers in ChatGPT](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt))
says custom MCP servers can be added on ChatGPT Pro (with read/fetch
permissions), Business and Enterprise/Edu, on the web only. In a Business
workspace only admins and owners can add one; in Enterprise/Edu, admins grant
the permission. On Free, Go or Plus, use a local path on this page with
`--sample` instead.

1. Deploy the demo ([Deploy it](./public-demo.md#deploy-it)), open the
   address Wrangler prints, and copy the connector address its page shows
   (it ends in `/mcp`).
2. In ChatGPT on the web, open [Plugins](https://chatgpt.com/plugins), press
   the plus button, then **Add custom MCP server**.
3. Name it `YNAB demo (sample data)` and paste the address as the **Server
   URL**. Choose **No authentication**, read the risk warning, select **I
   understand and want to continue**, then **Create as a plugin**, and install
   it.
4. In a new chat, type `@`, pick the plugin, and ask *"Review my month"* or
   *"Which subscriptions am I paying for?"*

ChatGPT asks you to confirm only tools that aren't marked read-only, and
every demo tool is marked read-only ([OpenAI's custom MCP docs](https://developers.openai.com/api/docs/guides/developer-mode)).
To use your own budget afterwards, follow one of the paths below.

### ChatGPT desktop app or Codex

OpenAI says the ChatGPT desktop app, the Codex CLI and the Codex IDE extension
share one MCP setup on the same computer, and that it takes local (STDIO)
servers ([OpenAI's MCP docs](https://developers.openai.com/codex/mcp)).

1. Add this to `~/.codex/config.toml`:

   ```toml
   [mcp_servers.ynab]
   command = "npx"
   args = ["-y", "ynab-mcp-server"]

   [mcp_servers.ynab.env]
   YNAB_API_TOKEN = "your-token"
   ```

   Or, in the desktop app, open **Settings → MCP servers → Add server**, name
   it `ynab`, choose **STDIO**, give the command `npx -y ynab-mcp-server`, save,
   then press **Restart**. OpenAI's steps don't show where the token goes in
   that form; if you find no place for it, add the `[mcp_servers.ynab.env]`
   lines above to `~/.codex/config.toml`.
2. Ask *"What are my YNAB plans?"*

### ChatGPT on the web

ChatGPT on the web needs the server at a public HTTPS address, so it needs
your own copy online. (OpenAI's Secure MCP Tunnel, for workspaces, isn't
covered here.) Do [Put your own server online](#put-your-own-server-online)
first. OpenAI's pages describe this on the web only; whether the plugin then
also works in the ChatGPT phone app wasn't checked.

Who can add a custom MCP server is OpenAI's to say, and it changes. Its help
center ([Connecting custom MCP servers in ChatGPT](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt))
names ChatGPT Pro (with read/fetch permissions), Business and Enterprise/Edu,
on the web only; full MCP is for Business and Enterprise/Edu. In a Business
workspace only admins and owners can add one; in Enterprise/Edu, admins grant
the permission. Plus, which YNAB lists for YNAB's own server, isn't named
there for custom servers. On Free, Go or Plus, use a local path on this page
instead.

1. Let ChatGPT sign in. In your copy's `wrangler.toml`, add ChatGPT's callback
   to the list, and commit. Your server redeploys by itself. If you emptied
   the list for Gemini, ChatGPT can already sign in; if you added Gemini's
   address, keep it in the list too. With the default list, it becomes:

   ```toml
   ALLOWED_REDIRECT_URIS = "https://claude.ai/api/mcp/auth_callback,https://claude.com/api/mcp/auth_callback,https://chatgpt.com/connector_platform_oauth_redirect"
   ```
2. In ChatGPT on the web, open [Plugins](https://chatgpt.com/plugins), press
   the plus button, then **Add custom MCP server**. Name it `YNAB`, paste your
   connector address (it ends in `/mcp`) as the **Server URL**, choose
   **OAuth** for authentication, read the risk warning and select **I
   understand and want to continue**, choose **Create as a plugin**, and
   install it.
3. When ChatGPT opens the sign-in, check that your server's approval page names
   `chatgpt.com`, press **Approve**, and sign in with GitHub. In a chat, type
   `@`, pick your plugin, and ask about your budget.

ChatGPT asks you to confirm any tool that isn't marked read-only, and this
server marks every reading and report tool read-only
([OpenAI's custom MCP docs](https://developers.openai.com/api/docs/guides/developer-mode)).
OpenAI uses the `connector_platform_oauth_redirect` address for servers that
announce issuer identification, as this one does
([OpenAI's authentication docs](https://developers.openai.com/plugins/build/auth)).
Otherwise ChatGPT uses an address of the form
`https://chatgpt.com/connector/oauth/<id>`, shown on the plugin's management
page in ChatGPT. If your server says **Client not allowed**, copy the exact
address from there into `ALLOWED_REDIRECT_URIS` instead.

## Put your own server online

ChatGPT and Gemini on the web need the server at a public address. The
quickest way is your own copy on Cloudflare Workers, with GitHub sign-in in
front so only you can connect. Follow steps 1 to 4 of
[Deploy to Cloudflare](./deploy-to-cloudflare.md): a YNAB token, a GitHub
OAuth app, the **Deploy to Cloudflare** button, and pointing the GitHub app at
your server. It takes about ten minutes, and one person's use should fit in
Cloudflare's free plan. Your Worker's home page then shows your connector
address, ending in `/mcp`.

Your copy is yours alone: one YNAB token, one GitHub account allowed to sign
in, and read-only until you change it. The token stays a Worker secret and
never reaches ChatGPT or Gemini. Anyone you let through the sign-in reaches
your YNAB account, so keep `ALLOWED_GITHUB_LOGIN` to your own username.

Don't put the plain HTTP server (`ynab-mcp-server-http`) on the internet for
this. It has no sign-in of its own, so anyone who found the address could use
your token.

## Letting it make changes

Every path starts read-only. To let the assistant create, edit and delete YNAB
records:

- **Local** (Antigravity, Gemini CLI, Codex, ChatGPT desktop): add
  `"YNAB_READ_ONLY": "false"` next to `YNAB_API_TOKEN` in `env`, or
  `YNAB_READ_ONLY = "false"` in the TOML.
- **Your Worker**: in your copy's `wrangler.toml`, change
  `YNAB_READ_ONLY = "true"` to `"false"`, and commit.

ChatGPT, Gemini, Gemini CLI and Antigravity all ask before a tool that changes
something runs.

## If something goes wrong

- **The server doesn't appear, or fails to start.** Check `node --version` is
  22 or 24+, and that the token is set. In Gemini CLI, check that the folder
  is trusted (`/permissions`).
- **"Client not allowed" on your server.** The app's callback address isn't in
  `ALLOWED_REDIRECT_URIS`. Add the exact address (see the ChatGPT and Gemini
  steps above), or set it to `""` and rely on the approval page.
- **"Access denied" after GitHub sign-in.** You signed in with a GitHub account
  other than `ALLOWED_GITHUB_LOGIN`.
- **"Setup isn't finished" on your server's home page.** A secret is missing.
  See [Deploy to Cloudflare](./deploy-to-cloudflare.md#if-something-goes-wrong).
- **ChatGPT or Gemini stops reaching your server about a month after you
  connected.** A sign-in to your server lasts 30 days. Connect again: in
  ChatGPT from the plugin's page, in Gemini by removing and re-adding the app
  under **Connected Apps**.
- **YNAB says too many requests.** YNAB's API allows 200 requests an hour per
  token, whichever server you use.

## What this page was checked against

Checked on 13 December 2026, and the ChatGPT demo path and who can add a
custom MCP server on 14 December 2026:

- **This server.** `npx -y ynab-mcp-server` starts and lists its tools, each
  reading tool marked read-only. A local copy of the Worker advertises OAuth
  sign-in with automatic client registration and PKCE, turns a ChatGPT
  sign-in away with "Client not allowed" while ChatGPT's callback is missing
  from `ALLOWED_REDIRECT_URIS`, and shows the approval page naming
  `chatgpt.com` once it is added.
- **The public demo, for ChatGPT.** A local copy of the demo Worker answers
  over streamable HTTP at `/mcp` with no sign-in: it starts a session,
  lists its tools, each marked read-only, and answers a tool call. Its first
  512 characters of instructions stand on their own, as OpenAI asks.
- **The apps' steps** come from OpenAI's, Google's and YNAB's own pages, linked
  above.

**Not tried end to end:** connecting from ChatGPT (to your own server or to
the public demo), the Gemini app,
Antigravity, Gemini CLI, Codex or the ChatGPT desktop app with a real account;
the address Gemini's custom apps sign in at, and whether the Gemini app keeps
the connection as this server renews its sign-in tokens; reconnecting after
30 days; a plugin added on ChatGPT's web in the ChatGPT phone app; the form
fields of the ChatGPT desktop app's **Add server**; the one-line
`agy mcp add` and `gemini mcp add` commands (both are in Google's docs, but
weren't run); and Cloudflare Access in place of GitHub sign-in for ChatGPT or
Gemini. If a step here is wrong for you, please
[open an issue](https://github.com/calebl/ynab-mcp-server/issues).

## Not affiliated with YNAB

We are not affiliated, associated, or in any way officially connected with
YNAB or any of its subsidiaries or affiliates. The official YNAB website can be
found at [https://www.ynab.com](https://www.ynab.com).

The names YNAB and You Need A Budget, as well as related names, tradenames,
marks, trademarks, emblems, and images are registered trademarks of YNAB.

This project is not affiliated with OpenAI or Google either.
