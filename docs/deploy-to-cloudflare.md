# Deploy to Cloudflare in five steps

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/calebl/ynab-mcp-server)

The button puts your own copy of this server on Cloudflare Workers, so you can
ask about your YNAB budget from claude.ai, the Claude mobile app, or any MCP
client that supports remote servers. Your computer doesn't need to be on.

It is yours alone: one YNAB token, one GitHub account allowed to sign in, and
read-only unless you turn writes on. The token stays on your Worker and is
never sent to the client. The steps take about ten minutes, and one person's
use should fit within Cloudflare's free plan.

What the button does for you: copies this repository into your GitHub account,
creates the storage the sign-in needs, builds and deploys the Worker, and
redeploys it whenever you push to your copy. What it can't do for you: the
YNAB token and the GitHub app below, which only you can create.

## 1. Get a YNAB token

In YNAB, open **Account Settings → Developer Settings → New Token**. Copy the
token somewhere safe for step 3.

## 2. Make a GitHub OAuth app

GitHub sign-in is how the server knows it's you. Open
<https://github.com/settings/applications/new> and fill in:

- **Application name**: anything, for example `My YNAB server`
- **Homepage URL**: `https://example.com` for now
- **Authorization callback URL**: `https://example.com/callback` for now

You'll replace both addresses in step 4, once your server has its own. Press
**Register application** and copy the **Client ID**. Then press **Generate a
new client secret** and copy the secret: GitHub shows it only once.

## 3. Press the button

Press **Deploy to Cloudflare** above, and sign in to Cloudflare (or create a
free account). Connect your GitHub account when asked: Cloudflare copies this
repository into it. Then fill in the four secrets:

| Secret | What to paste |
| --- | --- |
| `YNAB_API_TOKEN` | the token from step 1 |
| `GITHUB_CLIENT_ID` | the Client ID from step 2 |
| `GITHUB_CLIENT_SECRET` | the client secret from step 2 |
| `ALLOWED_GITHUB_LOGIN` | your GitHub username. Only this account can sign in |

Leave the other settings as they are, and deploy. The first build takes a few
minutes.

## 4. Point the GitHub app at your server

Open your Worker's address, shown when the deploy finishes. It looks like
`https://ynab-mcp-server.<your-subdomain>.workers.dev`, and its page shows two
addresses.

In your GitHub OAuth app (<https://github.com/settings/developers> → your
app), set **Authorization callback URL** to the callback address your Worker's
page shows, and **Homepage URL** to your Worker's address. Press **Update
application**.

If the page says **Setup isn't finished**, it lists the secrets that are
missing. Add each one in the Cloudflare dashboard: **Workers & Pages** → your
Worker → **Settings** → **Variables and Secrets** → **Add**, type **Secret**,
then deploy. Until every secret is set, the server refuses every sign-in.

## 5. Add it to Claude

In claude.ai, open **Customize → Connectors → Add custom connector**. (On a
Team or Enterprise plan, an owner adds it under **Organization settings →
Connectors → Add → Custom**, and you then find it under **Customize →
Connectors**.) Name it `YNAB` and paste the connector address from your
Worker's page (it ends in `/mcp`).

The dialog differs between accounts. If it asks how people sign in, choose
**Sign in now**. If it asks about the **OAuth client**, choose **Register
automatically**. If it shows OAuth client ID and secret fields instead (under
**Advanced settings**), leave them empty. Either way, the server registers
Claude by itself.

Add it, then press **Connect**. Your server shows an approval page: check that
the address on it is claude.ai, press **Approve**, and sign in with GitHub.

That's it. The connector now works everywhere you use Claude, including the
mobile app. Try "How much did I spend on groceries last month?"

A connection lasts 30 days from when you sign in, and using the
connector doesn't extend it. After that, Claude can't reach your server until
you connect the connector again, approve, and sign in with GitHub, as above.

## Later

- **Let it make changes.** The server starts read-only. To let your assistant
  create, edit and delete YNAB records, open `wrangler.toml` in your copy on
  GitHub, change `YNAB_READ_ONLY = "true"` to `"false"`, and commit. Your
  Worker redeploys by itself. Change it in the file rather than the dashboard,
  so later deploys keep it.
- **Use another MCP client.** Sign-in sends access only to claude.ai and local
  clients. To add another remote client, such as ChatGPT, add its callback URL
  to `ALLOWED_REDIRECT_URIS` in `wrangler.toml` the same way. See
  [Restricting redirects](../DEPLOY.md#restricting-redirects-optional), and
  for ChatGPT and Gemini step by step,
  [Use YNAB with ChatGPT or Gemini](./chatgpt-and-gemini.md).
- **Get updates.** Your copy doesn't follow this repository by itself. To
  update, clone your copy, run
  `git pull --no-rebase --allow-unrelated-histories https://github.com/calebl/ynab-mcp-server main`
  in it, keep your own values where `wrangler.toml` conflicts, commit, and
  push. Every push to your copy redeploys your Worker.
- **Add the extras.** Calendar reminders, the auto-budget service, category
  suggestions, a default plan, and Cloudflare Access instead of GitHub sign-in
  are all in [DEPLOY.md](../DEPLOY.md). That page is written for a deploy by
  hand. Your copy is rebuilt from its own `wrangler.toml` on every push, so
  follow it with two changes, or the next push undoes your extras:
  - **Secrets go in the dashboard.** Wherever DEPLOY.md runs
    `npx wrangler secret put NAME`, add `NAME` in the Cloudflare dashboard
    instead, as in step 4, type **Secret**. Deploys never remove secrets.
    `ALLOWED_REDIRECT_URIS` is the exception: it is already a variable in
    `wrangler.toml`, so change it there, not as a secret.
  - **Everything else goes in `wrangler.toml`.** Wherever DEPLOY.md edits
    `wrangler.jsonc`, make the same change in your copy's `wrangler.toml`,
    written as TOML, and commit it. Don't create a `wrangler.jsonc`: git
    ignores it, so your copy's builds never see it. A variable, schedule or
    database added only in the dashboard is also replaced at the next push.

  For example, the reminders and the auto-budget service need the hourly
  schedule below, and the auto-budget service also needs its database, with
  the `database_id` that `npx wrangler d1 create ynab-autobudget` prints.
  Settings such as `AUTOBUDGET_MODE = "shadow"` go under `[vars]`.

  ```toml
  [triggers]
  crons = ["0 * * * *"]

  [[d1_databases]]
  binding = "AUTOBUDGET_DB"
  database_name = "ynab-autobudget"
  database_id = "<id from wrangler d1 create>"
  migrations_dir = "migrations"
  ```

  To switch to Cloudflare Access, also delete the `ALLOWED_REDIRECT_URIS` line
  from `wrangler.toml`: with Access, the Access application decides where
  sign-in may go, and the Worker answers every request with a 500 while both
  are set.

## If something goes wrong

- **GitHub says "The redirect_uri is not associated with this application"
  (`redirect_uri_mismatch`).**
  The callback address in your GitHub app doesn't match. Copy it again from
  your Worker's page (step 4).
- **"Server not configured" or "Setup isn't finished".** A secret is missing,
  blank, or (for `ALLOWED_GITHUB_LOGIN`) not a GitHub username. Your Worker's
  page names it.
- **"Access denied" after GitHub sign-in.** You signed in with a GitHub account
  other than `ALLOWED_GITHUB_LOGIN`.
- **"Client not allowed".** The client isn't claude.ai or a local client. See
  "Use another MCP client" above.
- **The connector stopped working about a month after you connected.** A
  sign-in lasts 30 days. Connect again, as in step 5.

## Not affiliated with YNAB

This project is not affiliated, associated, or in any way officially connected
with YNAB or any of its subsidiaries or affiliates. The official YNAB website
is at [https://www.ynab.com](https://www.ynab.com). The names YNAB and You
Need A Budget, as well as related names, tradenames, marks, trademarks,
emblems, and images are registered trademarks of YNAB.
