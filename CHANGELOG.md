# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.13.4] - 2026-12-31

### Security
- Updated the locked `ws` to 8.23.4 in response to GHSA-w7p6-25gg-jppr and GHSA-25qv-j4h4-x525 (denial of service while parsing WebSocket frames). The lockfile held two vulnerable copies: 8.21.3 for the MCP inspector behind `npm run debug`, and 8.21.0 that `miniflare` (through `wrangler`) pins exactly. Even the newest `miniflare` pins a vulnerable 8.23.1, so a top-level npm `overrides` entry lifts both to the patched release, as for `undici`. Neither server was exposed: `ws` is a development-only dependency of the inspector and the local Worker tooling, and neither the npm package, the Claude Desktop extension nor the Worker bundle includes it. The npm package's dependency ranges and `dist/` are unchanged.

## [0.13.3] - 2026-12-31

### Changed
- The Claude Code plugin now starts 0.13.2 (`npx -y ynab-mcp-server@0.13.2`), so plugin users get the fixes in 0.13.2. Claude Code doesn't update plugins from this marketplace by itself: update it from `/plugin` or with `claude plugin update ynab-mcp-server@ynab-mcp-server`.
- The bug report form's version placeholder is 0.13.2.

### Added
- The README links to the maintainer's Buy Me a Coffee page (https://buymeacoffee.com/caleblenoir), beside the line asking for a GitHub star, and `.github/FUNDING.yml` names the same account so GitHub shows a *Sponsor* button on the repository.

### Removed
- The *Welcome* workflow no longer comments on a person's first pull request, only on their first issue, and its token can now write only to issues. Commenting on a pull request from a fork needs the `pull_request_target` event, which GitHub blocks on public repositories by default, so the workflow's first run, on a pull request, ended in *startup_failure* without running.

### Fixed
- A YNAB 401 now says the YNAB API token was rejected (401 Unauthorized) and to check `YNAB_API_TOKEN`, instead of a bare "Unauthorized" that reads like a sign-in failure to the server's own client.

### Security
- `.gitignore` now covers `.env` and `.env.*`, the usual places to keep a `YNAB_API_TOKEN`, so a token saved in one of them in your checkout can't be committed by accident.
- Updated the locked `vite` from 7.3.7 to 7.3.8 in response to GHSA-p4f5-76q4-ffq7 (remote code execution through a network-exposed dev server). Users never get it: `vite` is only a transitive development dependency of `vitest` and `@vitest/coverage-v8`, used to run the tests, and neither the npm package, the Claude Desktop extension nor the Worker bundle includes it. The npm package's dependency ranges and `dist/` are unchanged.
- Updated the locked `hono` from 4.13.18 to 4.13.28 in response to GHSA-fchq-xxfc-3c5m (Host-header path confusion in the AWS Lambda adapter). None of the server entry points exposed it: nothing runs on AWS Lambda or loads `hono`'s Lambda adapter. `hono` is only a transitive dependency of `@modelcontextprotocol/sdk`; the stdio server (`src/index.ts`) never loads it, the Worker bundle does not include it, and the streamable-HTTP entry (`src/http.ts`) loads only `hono/ws` through `@hono/node-server`. The npm package's dependency ranges and `dist/` are unchanged.

## [0.13.2] - 2026-12-15

### Fixed
- Releases carry the Claude Desktop extension (`.mcpb`) again, from this one on. This repository's releases are immutable, which refuses new assets once a release is published, so 0.13.1's bundle couldn't be attached and that release has no `.mcpb`. The *Claude Desktop extension* workflow now takes a manual run with the release's tag, which builds the bundle from that tag and uploads it to the draft release before it is published; RELEASING.md's step 2 says how. When a release is published, the workflow only checks that the bundle is there, and fails saying so if it isn't.
- The README's Claude Desktop extension step says that 0.13.1 has no `.mcpb`, and points to 0.13.0's bundle or to building 0.13.1's.
- *Publish to MCP Registry* stops with a clear message, before publishing anything, when *include_mcpb* is ticked and the release has no bundle, and says to run it again with *include_mcpb* unticked; before, `gh` failed with "no assets match the file pattern".
- The Worker's calendar reminder says "GOOGLE_SERVICE_ACCOUNT_JSON is not valid JSON" (or "is not a JSON object") when that setting can't be read, instead of passing on JavaScript's own parse error, which repeats a few characters of the setting's value. The hourly job now catches a failed reminder and logs `nag failed:` with the error's message, as the auto-budget run already did, instead of leaving it as an unhandled rejection.

### Added
- A *Welcome* workflow posts one comment on a person's first issue and on their first pull request in this repository: thanks, what happens next (for a pull request: the tests on Node.js 22, 24 and 26, the automated review, and the maintainer's review), and that if ynab-mcp-server helps them, a star on GitHub helps other YNAB users find it. It skips bots and the repository's owner, members and collaborators, never checks out or runs a pull request's code, and its token can write only to issues and pull requests. The pull request template and the bug and feature forms carry the same thank-you and star line.
- A *Contributors* section near the end of the README thanks each person outside the maintainer who has contributed code, docs or fixes, by GitHub handle with a link to their profile and, where there is one, to their pull requests, and points newcomers to the `good first issue` label.

### Changed
- The Claude Code plugin now starts 0.13.1 (`npx -y ynab-mcp-server@0.13.1`), so plugin users get the no-token message, `--help` and `--version`, and the other fixes in 0.13.1. Its README, and the README's *Claude Code plugin* section, no longer say the server doesn't start until the token is set: if it starts without one, every tool says the token is not set and where to get one. Claude Code doesn't update plugins from this marketplace by itself: update it from `/plugin` or with `claude plugin update ynab-mcp-server@ynab-mcp-server`.
- The Claude Desktop extension's one-line description says what it is for, beside YNAB's own server: balance forecasts, recurring charges and a year in review, read-only by default. It said "Read and manage your YNAB plan", which left out that it starts read-only.
- The bug report form's version placeholder is 0.13.1.
- The README says near the top where your YNAB token is kept (your app's MCP config or environment, the plugin's or extension's settings, or your own Worker's secret) and that the server sends it only to YNAB's API and never shows it to the model, with a link to the FAQ's answer.
- The FAQ and *YNAB with Claude, ChatGPT, Gemini or another AI assistant* no longer say that YNAB's own MCP server offers guides for tasks such as a monthly review: YNAB's API documentation and its help page on the server, read on 15 December 2026, list no such guides. What they say it can do beyond this server (hiding categories, snoozing targets, editing category groups) stays.

## [0.13.1] - 2026-12-15

### Fixed
- With no YNAB token, the stdio server says so when it starts and every tool answers "YNAB API Token is not set" with a pointer to `--sample` and to where a Personal Access Token comes from (in YNAB, Account Settings → Developer Settings → New Token), without calling YNAB; the HTTP server's refusal to start names both too.
- `ynab-mcp-server --help` prints short usage (its flags and the settings it reads) and `--version` (or `-v`) prints the version, each on stdout, and exit; before, both started the server, which then waited silently for a client. An option the server doesn't know, such as the typo `--samples`, is named in a warning on stderr; the server still starts as before. Every other launch is unchanged, and stdout still carries only MCP. The stdio server now reports the version from `package.json`.
- Sample mode (and the public demo) no longer leads the assistant to offer changes it can't make: each write tool's description starts by saying it isn't available in sample mode, and the instructions ask the assistant to offer analysis, not changes. The tools stay listed and still refuse.
- `ynab_list_plans` no longer says write mode adds tools that import transactions: YNAB deprecated its import call, and the import tool imports nothing.
- DEPLOY.md names Claude's current menu for adding the connector: Customize → Connectors → Add custom connector.
- The year in review's biggest one-off purchase names the right payee for a split whose parts have different payees: the transaction's own payee, or, when it has none, every part's payee (largest part first). It named only the largest part's payee.
- An error whose `error` field is `null` (`{ error: null }`) now turns into an error message, instead of throwing a `TypeError` while the message is built.
- The README's Claude Desktop extension step links the `.mcpb` file on the latest release, which every release now carries, instead of waiting for one that does.
- DEPLOY.md no longer says the Worker's tool set includes create, update and delete: write tools have been off by default since 0.11.0. It says what an open endpoint would still expose read-only, and that the write tools come only with `YNAB_READ_ONLY` set to `"false"`.
- The contributor guidance matches the code: the tool template in the `ynab-tool-development` skill returns errors with `isError: true`, converts milliunits with `toDollars`, names the tool `ynab_…`, and covers the four entry points (stdio, HTTP, Worker and public demo Worker), sample mode and prompts; AGENTS.md's architecture names prompts and sample mode.
- [docs/local-models.md](./docs/local-models.md) says which server versions its test ran (0.12.0, and a development build with account names) and that the model runs were not repeated since, and gives the read-only tool list's size today (about 38,200 characters, against 29,600 on 0.12.0), so the context it needs is larger.
- RELEASING.md lists the public demo Worker's version (`DEMO_VERSION`) among the files a release bumps, and `src/tests/releaseMetadata.test.ts` checks both Workers' versions against `package.json`.
- The public demo guide and the Claude Desktop extension's manifest give the Node.js versions the package supports, 22, or 24 and later; they said 22 or later, which let in Node.js 23.
- `ynab_create_transaction` refuses a credit card payment category, by name, by id or on a split line, and so does a split made with `ynab_update_transaction`. YNAB's API spec says these categories "are not permitted and will be ignored if supplied", so the transaction was saved uncategorized while the tool reported the category. The error points to a transfer to the card account, or to assigning money to the category. A transfer that names the card's payment category still goes through, as before: the category is left off, and the answer says so. Ported from [@fdatoo](https://github.com/fdatoo)'s fork.
- `ynab_spending_by_category`, `ynab_spending_by_payee` and `ynab_detect_recurring` leave out YNAB's starting balance and balance adjustment entries ("Starting Balance", "Manual Balance Adjustment", "Reconciliation Balance Adjustment"); a credit card's opening debt counted as spending. The year in review already left them out, and now uses the same list. Ported from [@fdatoo](https://github.com/fdatoo)'s fork.
- `ynab_update_transaction` with `payeeName` and no `payeeId` now sends `payee_id: null`, which YNAB's API spec says it needs before it uses the name; before, the rename could leave the old payee in place. On a split transaction it refuses a new amount, date or category, which YNAB ignores or won't change, instead of reporting an update that changed nothing; a memo, payee, flag, cleared or approved change still goes through. Ported from [@issmirnov](https://github.com/issmirnov)'s fork.
- Transactions more than a year old are found again. Since YNAB's API began treating a missing `since_date` as one year ago on its plan, account, category and payee transaction lists, `ynab_get_transactions` without `sinceDate` silently left out older transactions (its searches and totals too), `ynab_bulk_update_transactions` refused a category change on an older transaction as "not found", `ynab_suggest_categories` and the Worker's calendar reminder missed older unapproved or uncategorized transactions, and so did the Worker's auto-budget service on its first sync. Each now asks for the whole history explicitly, as `ynab_reconcile_account` already did; so do the auto-budget service's later syncs, so an older transaction that is approved or categorized in YNAB is updated there too, and a plan `month` read, where YNAB's spec doesn't state the default but naming the whole history costs nothing. An auto-budget service whose first sync ran, or started, on an earlier version reads every unapproved or uncategorized transaction once more, beside its next sync, so one older than a year that it missed is found too. Ported from [@issmirnov's fork](https://github.com/issmirnov/ynab-mcp-server), which found and fixed the same problem.
- `ynab_apply_category_suggestions` now rejects YNAB balance-adjustment transactions (`balance_adjustment`) and transfers identified only through the payee (`transfer`), matching `ynab_suggest_categories`. If the plan's payees can't be loaded, it writes nothing and answers `success: false`.
- The auto-budget service's run record now says when a notification failed to send, or was sent but not recorded as sent (so the next run may send it again). Before, a failure of the "cannot see its plan" alert was dropped without a trace, and a sent alert whose record failed was reported as a failed send. Reported by @masboyalexandria in #167.
- `debugging/getBudgetMonth.js` and `debugging/getCategory.js` now use `planId` in their usage lines and parameters, report month fetch failures as "month" instead of "category", and are documented under [Development](./README.md#development).

### Added
- An [FAQ](./docs/faq.md): affiliation, how this differs from YNAB's own server, where the token is kept, what data leaves your computer, read-only mode, sample mode, which apps work, local models, prompt injection, cost, and how to report a bug or contribute. The README's Quick start links to it.
- A guide, [How to use YNAB with Claude, ChatGPT or another AI assistant](./docs/ynab-with-ai.md): when to pick YNAB's own hosted MCP server and when this one, checked against YNAB's own pages, and how to connect each app, with links to sample mode, the public demo and the ChatGPT and Gemini guide. The README and the ChatGPT and Gemini guide link to it.
- A public demo Worker that serves the made-up sample plan to anyone, with no sign-in, so people can try the server in claude.ai by pasting one address. It is its own Worker (`wrangler.demo.toml`, `src/worker/demo/`), deployed with `npm run deploy:demo`; it reads no token or other setting, makes no outbound request, refuses writes, takes one message of at most 64 KiB per request, and has an optional per-address rate limit. The Deploy to Cloudflare button and `npm run deploy` are unchanged. See [docs/public-demo.md](./docs/public-demo.md).
- The public demo can be added to ChatGPT on the web as a custom MCP server with **No authentication**, on the plans OpenAI's help center names (Pro, with read/fetch permissions, Business and Enterprise/Edu; in Business, admins and owners); Free, Go and Plus users are pointed to the local `--sample` mode. Its page and [docs/public-demo.md](./docs/public-demo.md) give ChatGPT's steps, and the ChatGPT and Gemini guide has a "Try it in ChatGPT on sample data" path. Its instructions now open, within the first 512 characters that OpenAI asks to be self-contained, with what the assistant must not get wrong: it is ynab-mcp-server's demo, not YNAB's own server, the data is made up, and it can't change anything. Tools, transport and how claude.ai connects are unchanged.
- A page for YNAB users who want to see where their balance is heading and what they pay on repeat, [docs/balance-forecast-and-recurring-charges.md](./docs/balance-forecast-and-recurring-charges.md): what `ynab_balance_forecast` and `ynab_detect_recurring` answer, with figures from the sample plan, how to try them with `--sample`, and where YNAB's own server fits. The README's tool list, the guide to using YNAB with AI and the ChatGPT and Gemini guide link to it. The README, the FAQ and both guides now say YNAB's tool list doesn't list a balance forecast or a recurring-charge finder, rather than that it has none.
- A `glama.json` naming the maintainer, so the Glama MCP directory can let them claim the listing.
- `src/tests/dates.test.ts` covers the calendar helpers behind the balance forecast, recurring-charge detection and reconciliation: month ends, leap years, negative month offsets and year boundaries.

### Changed
- `ynab_bulk_approve_transactions` is still deprecated in favour of `ynab_bulk_update_transactions` with `approved`, but it stays: its description and the README no longer say it will be removed in the following release, as they did from 0.11.0, and no removal date is set.
- The test workflow runs the tests with coverage, so the coverage upload has the report it sends and the 100% coverage threshold on `src/worker/access.ts` is enforced on every pull request. Before, the upload found no report and the threshold never ran.
- The Claude Code plugin now starts 0.13.0 (`npx -y ynab-mcp-server@0.13.0`), so plugin users get sample mode, `ynab_year_in_review` and the check-ups. Claude Code doesn't update plugins from this marketplace by itself: update it from `/plugin` or with `claude plugin update ynab-mcp-server@ynab-mcp-server`.
- The read tools' descriptions say what each returns (fields, amounts in the plan's currency, sign, ordering and defaults) and which sibling tool to use instead, so an assistant picks the right one. `ynab_list_plans` says its ids are what `planId` takes and that the write tools come only with `YNAB_READ_ONLY=false`. No tool's name, inputs, behaviour or read-only status changed. The read-only tool list grows from about 7,600 to 11,800 characters of descriptions.
- The README says near its top that the server is read-only by default, and links the guide to using YNAB with ChatGPT, Claude or Gemini. The FAQ answers "Does YNAB have an AI assistant?" and "Can ChatGPT read my YNAB budget?". The npm description and keywords and the MCP Registry description name Claude, ChatGPT and read-only by default.
- The sample plan adds up the way YNAB does: its accounts, net of the card, now hold Ready to Assign plus every category's balance, with Savings holding what the plan has set aside. Before, the categories held about $33,000 but the accounts about $2,400. This also changes `--sample` mode: the balance forecast over every account now starts from about $33,000.
- The Dockerfile builds in two stages from the lockfile (with the repository's `.npmrc`), keeps only runtime dependencies (about 300 MB, was about 1 GB), runs as the `node` user and takes arguments, so `docker run -i --rm IMAGE --sample` works. A `.dockerignore` keeps local `node_modules`, builds and secrets such as `.dev.vars` out of the image.
- When the stdio or HTTP server starts, it writes one more line to stderr, after the startup message: if ynab-mcp-server helps you, a star on GitHub helps other YNAB users find it. It never goes to stdout, a tool result, a tool description or the server's instructions, so the assistant doesn't see it. It is left out while the token is missing and after the HTTP server's warning about open write tools, and `YNAB_HIDE_STAR_LINE=true` leaves it out always.
- The release steps now live only in [RELEASING.md](./RELEASING.md), including the one-time npm Trusted Publisher setup; the README's *Releasing* subsection links there instead of repeating them.

### Deprecated
- `ynab_import_transactions` imports nothing and will be removed in a following release. YNAB deprecated the API call behind it: YNAB now imports transactions on linked accounts by itself, and the call performs no import and always returns an empty list (the `ynab` library marks `importTransactions` deprecated from 5.0.0). The tool no longer calls YNAB; it returns `deprecated: true`, no transaction ids and a message saying nothing was imported, and its description says the same. Its name and inputs are unchanged, so existing calls still work, and it is still listed only with `YNAB_READ_ONLY=false`.

## [0.13.0] - 2026-12-14

### Added
- A sample mode to try the server with no YNAB account: `npx -y ynab-mcp-server --sample` (or `YNAB_SAMPLE_DATA=true`) serves a made-up plan built into the package, with dates that move with the day. It needs no token and ignores one, never calls YNAB, lists the write tools but has each refuse, leaves out AI categorization, and tells the assistant, in its instructions and after every reply (input errors included), that the data is made up. The prompts and reports work on it. See [Try it with sample data](./README.md#try-it-with-sample-data-no-ynab-account). The HTTP server refuses to start with it, rather than serve a real budget.
- MCP Registry metadata: `package.json` declares `mcpName` (`io.github.calebl/ynab-mcp-server`) and `server.json` describes the npm package, its stdio transport and its environment variables, ready for `mcp-publisher publish` once a release with `mcpName` is on npm. Pull requests validate `server.json` with the registry's validator, and the manually run *Publish to MCP Registry* workflow publishes a released version. See [RELEASING.md](./RELEASING.md).
- A Claude Desktop extension (MCP Bundle): `npm run pack:mcpb` builds `ynab-mcp-server-<version>.mcpb` from `mcpb/manifest.json`, with the YNAB token as a secret setting, an optional default plan, and read-only mode on by default. Pull requests build it, and publishing a GitHub release attaches it to the release.
- A **Deploy to Cloudflare** button for the remote Worker, with a five-step guide in [docs/deploy-to-cloudflare.md](./docs/deploy-to-cloudflare.md). `wrangler.toml` is the button's config (GitHub sign-in, `OAUTH_KV` created on deploy, write tools off, grants only to claude.ai and loopback clients), and `.dev.vars.example` lists the four secrets it asks for. A local `wrangler.jsonc` from the manual route still takes precedence.
- The Worker's home page shows its GitHub callback and `/mcp` connector addresses and, until setup is finished, which settings are still missing, by name only.
- `ynab_year_in_review`: a read-only review of one plan's year, with facts in plain words and a share card of shares and counts with no amounts or payee names. See [docs/year-in-review-example.md](./docs/year-in-review-example.md) for its reply on sample data.
- Five ready-made check-ups, served as MCP prompts by the stdio server, the HTTP server and the Worker: `monthly-review`, `overspending-check`, `subscription-audit`, `cash-flow-check` and `spending-trends`. Each tells the assistant which read tools to call and how to sum up the result; every argument is optional, and a blank one means its default (`spending-trends` takes 3 to 24 months, so there is always a month to compare), and they work in read-only mode. The Claude Desktop extension serves them too.
- A sample-data demo in [docs/demo/](./docs/demo/README.md) and at the top of the README: a GIF, stills and the full transcript of the real server answering four questions about a made-up plan, run in the sample mode above. Its cash-flow answer shows the average over full months only, with the running month marked and left out of it. `node scripts/demo/record.mjs` rebuilds it.
- A `.mcp.json` at the repository root that starts the published package with `npx -y ynab-mcp-server@latest`, for plugin directories that look for one.
- A guide to running the server with a model on your own computer: [docs/local-models.md](./docs/local-models.md).
- A Claude Code plugin and plugin marketplace in the repository: `/plugin marketplace add calebl/ynab-mcp-server`, then `/plugin install ynab-mcp-server@ynab-mcp-server`. The plugin (`plugins/ynab-mcp-server/`) starts the published package with `npx`, pinned to an exact version (`ynab-mcp-server@0.12.0`), and asks for the YNAB token at install as a masked setting that Claude Code keeps in its credential store. See [Claude Code plugin](./README.md#claude-code-plugin) and, for moving the pin at each release, [RELEASING.md](./RELEASING.md).
- Contributor files: [CONTRIBUTING.md](./CONTRIBUTING.md) (setup, checks and what a pull request needs), a [code of conduct](./CODE_OF_CONDUCT.md) (Contributor Covenant 2.1), a [security policy](./SECURITY.md) that routes reports to GitHub's private vulnerability reporting and warns never to post a YNAB token, bug and feature issue forms, and a pull request template.
- [Use YNAB with ChatGPT or Gemini](./docs/chatgpt-and-gemini.md): when to pick YNAB's own hosted server and when this one, how to run this one locally from Antigravity, Gemini CLI, Codex or the ChatGPT desktop app, and how to connect ChatGPT or Gemini on the web to your own Cloudflare Worker. Linked from the README's Quick start and the deploy guide.

### Changed
- `ynab_balance_forecast` takes account names as well as ids in `accountIds` (e.g. `["checking"]`, or one name as a plain string, `"checking"`), and `ynab_get_transactions` and `ynab_list_scheduled_transactions` take a name in `accountId`. A name equal to an account's name, ignoring case, wins first; otherwise names are scored like the write tools' `accountName`, ignoring case and spacing. A value equal to an account's id always wins, an id-shaped value is never read as a name, and among equally good matches an open account beats a closed one. A name that still matches two accounts equally, or matches none, is an error that names the candidates or lists the accounts. When a name was used, the response says which account it was taken to mean (`account_matches` or `account_match`). An id-shaped `accountId` costs no extra request.
- A `planId` that is just the name of the setting (`YNAB_PLAN_ID`, `$YNAB_PLAN_ID`, `<YNAB_PLAN_ID>` and the like, or `YNAB_BUDGET_ID`) now means the configured default plan, in every tool. With no default plan configured it is refused with a message saying to pass an id from `ynab_list_plans`, instead of reaching YNAB as an id that does not exist.
- With GitHub sign-in, the Worker now fails closed while `YNAB_API_TOKEN`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` or `ALLOWED_GITHUB_LOGIN` is unset or blank: every request but the home page gets a 500, including `/mcp`, token refreshes and client registration, so no grant can be issued, refreshed or used. Before, only the sign-in pages checked them, and `YNAB_API_TOKEN` not at all. `ALLOWED_GITHUB_LOGIN` must look like a GitHub username (letters, digits, hyphens and underscores); surrounding whitespace and a leading `@` are ignored, and a value with spaces, an `@` inside, or `<` `>`, such as an email or a `<placeholder>`, counts as unset.
- `/mcp` now also checks that the caller's token was granted to the login `ALLOWED_GITHUB_LOGIN` names now (ignoring case), so changing that setting cuts off tokens issued to the previous account.
- `ynab_cash_flow` leaves out months after the current one (YNAB lists them once money is assigned ahead), marks the current month `partial`, and averages `average_monthly_net` over the full months in the window only, falling back to the current month when nothing else is in it. A new `average_months` says how many months the average covers. Totals still cover every month listed.
- The Claude Code plugin's README, the README and RELEASING.md now say that Claude Code doesn't update plugins from this marketplace by itself (auto-update is off by default for marketplaces outside Anthropic's own), and how to update or turn auto-update on.
- The deploy guide says that a connection lasts 30 days from sign-in, and that you then connect again.

### Fixed
- A stale default plan (`YNAB_PLAN_ID`) is explained, with the plans the token can see, also when a call passes a placeholder such as `YNAB_PLAN_ID` as `planId`. Before, that case got only YNAB's bare "Resource not found".
- With GitHub sign-in, pressing **Deny** on the Worker's approval page now sends `iss` back with the `access_denied` error, as on a successful sign-in, so clients that check it on every authorization response (RFC 9207), such as ChatGPT, accept it.

### Security
- Updated the locked `cross-spawn` from 7.0.6 to 7.1.2 in response to GHSA-ghv9-86vm-4v8m (command injection on Windows when spawning batch files). None of the server entry points exposed it. `cross-spawn` is only a transitive dependency of `@modelcontextprotocol/sdk`, which loads it only from its stdio client transport for spawning a server process; the stdio server (`src/index.ts`), the streamable-HTTP entry (`src/http.ts`) and the Worker bundle never load that transport. The npm package's dependency ranges and `dist/` are unchanged.

## [0.12.0] - 2026-12-03

### Added
- `ynab_update_payee` renames a payee.
- `ynab_reconcile_account` reconciles an account against a statement balance, dry run by default, with an opt-in balance adjustment on a mismatch. The adjustment is categorized to Ready to Assign on a budget account and left uncategorized on a tracking account.
- `ynab_plan_summary` accepts `goalSummary: true` to add a `goal_summary` block for the month's categories with a goal: `goal_count`, `total_under_funded`, `average_percentage_complete` (categories without a percentage are left out of the average) and `by_goal_type` with a `count` and `under_funded` per goal type. Snoozed goals are skipped.
- `ynab_create_category` creates a category in a group given as `categoryGroupId` or `categoryGroupName`, with an optional `note`, `goalTarget` (in dollars; YNAB makes it a "needed for spending" target) and `goalTargetDate`. A group id wins over a name. Names match exactly, ignoring case, spacing and leading emoji, and never loosely: on a miss nothing is written and the error lists the closest names so the call can be retried. With `createGroupIfMissing: true`, the group is created when no group has that name; a name that matches a hidden group, an internal group or Credit Card Payments, or several groups, is reported instead, and an unknown group id is always an error. A category name already used in the group is refused, which guards against accidental repeats but not against concurrent calls. If the group is created but the category is not, the error includes `createdGroup` so it can be reused. Inputs are validated before anything is read or written: blank names, group names over 50 characters, dates that aren't on the calendar, and negative or non-finite targets are rejected.
- `ynab_update_category` renames a category, moves it to another existing group (never creating one), or changes its note or target. The category is found by `categoryId` or `categoryName` (exact names only; a miss changes nothing and lists the closest names), hidden categories included; internal and credit card payment categories are refused. Only the fields passed are sent, `note: ""` clears the note, a rename or move that would duplicate a name in the target group is refused (a note or target edit is not affected by names that already clash), and the response shows the category `before` and `after`. Both tools are write tools, so they are registered only when `YNAB_READ_ONLY` is `false`. YNAB's API can't hide, delete or reorder categories.

### Changed
- `ynab_list_accounts` returns each account's `note`, `last_reconciled_at`, `direct_import_linked` and `direct_import_in_error`.
- `ynab_list_categories` accepts `month` and `includeHidden`, and returns more goal fields (`goal_target_date`, `goal_under_funded`, `goal_cadence`, `goal_needs_whole_amount`) plus `category_group_id`, `category_group_name`, `hidden`, `deleted`, and `note`.
- `ynab_plan_summary` leaves snoozed goals out of `underfunded`, as the auto-budget service does.

## [0.11.0] - 2026-11-27

### Changed

- **Upgrade step: set `YNAB_READ_ONLY=false` to keep the write tools.** The server is now read-only unless you opt in. The stdio server, the HTTP server and the Worker register tools that write to YNAB only when `YNAB_READ_ONLY` is `"false"` (case-insensitive; surrounding whitespace is ignored). Unset, empty or any other value leaves them out of the tool list, so after upgrading they do not appear until you set it. Previously write tools were on unless `YNAB_READ_ONLY` was `"true"`. The HTTP server's startup warning about write tools on a non-loopback address and the Worker's sign-in page follow the new default. The Worker's `wrangler.example.jsonc` keeps the safe read-only default.
- `ynab_get_transactions` accepts `month` and returns `account_id`, `payee_id` and `category_id` on each row.

### Added
- `ynab_list_plans` returns each plan's `last_modified_on`, `first_month`, `last_month`, `date_format` and `currency_format` alongside `id` and `name`. A field YNAB does not return for a plan is omitted.
- `ynab_list_scheduled_transactions` accepts an optional `scheduledTransactionId` and then returns only that scheduled transaction, in the same row shape, and an optional `accountId` to list only that account's scheduled transactions (ignored when `scheduledTransactionId` is given).
- `ynab_get_transactions` accepts `transactionId` to return just that one transaction, ignoring every other filter.
- `ynab_bulk_update_transactions` updates up to 500 transactions in one API call and reports which were saved. It rejects, per item, a category change on a split transaction.

### Deprecated

- `ynab_bulk_approve_transactions` is deprecated in favour of `ynab_bulk_update_transactions` with `approved`, and will be removed in the following release.

## [0.10.0] - 2026-11-18

### Added
- `ynab_get_transactions` returns `import_payee_name` and `import_payee_name_original`, which appear only on imported transactions. `import_payee_name` is the payee name YNAB used at import, before payee rename rules, and `import_payee_name_original` is the original text from the bank statement.
- `ynab_manage_scheduled_transaction` creates, updates or deletes a scheduled transaction, chosen with `action`. It covers the account (`accountId` or a fuzzy-matched `accountName`), `date`, `frequency`, `amount`, payee, category (`categoryId` or `categoryName`), `memo` and `flagColor`. An update changes only the fields given, so moving a recurring charge to another account is one call with `scheduledTransactionId` and `accountName`. It is a write tool, so read-only mode omits it, and it is marked destructive because `delete` cannot be undone. Creating or editing split scheduled transactions is refused, since the YNAB API does not support it. `ynab_list_scheduled_transactions` stays the way to find ids.

### Security
- Updated the locked `@hono/node-server` from 2.1.5 to 2.1.8 in response to GHSA-jpvv-r467-5p4w (a backslash in the request path is parsed as a path separator) and GHSA-qv5m-9pm6-hqp3 (unhandled `ECONNRESET` on the socket during an asynchronous WebSocket upgrade). None of the server entry points exposed either vulnerable code path. The stdio server (`src/index.ts`) never loads `@hono/node-server`, and the Worker bundle does not include it. The streamable-HTTP entry (`src/http.ts`) loads it through the SDK's Streamable HTTP server transport, which uses only its request-to-`Request` conversion. That entry routes on the exact raw path (`/mcp`, `/healthz`) before the transport sees a request, so a path with a backslash gets a 404. It runs on `node:http` with no WebSocket upgrade handling.
- Updated the locked `hono` from 4.13.13 to 4.13.18 in response to GHSA-3gg2-335m-rxc6 (the `css` helper does not escape a closing tag split between the template and a value), GHSA-h7mg-cq63-vhpq (`RegExpRouter` skips wildcard middleware for some route sets), GHSA-4m76-xfj5-7975 (`mount()` can forward a path that bypasses middleware), GHSA-4h7h-rv7c-7m2v (`validator('form')` skips validation for some `multipart/form-data` requests) and GHSA-46wx-v44x-9hh2 (`csrf()` does not check `text/ping` hyperlink-auditing requests). None of the server entry points exposed any of them. `hono` is only a transitive dependency of `@modelcontextprotocol/sdk`, and nothing imports the `css` helper, a router, `mount()`, `validator()` or `csrf()`. The stdio server (`src/index.ts`) never loads `hono`, and the Worker bundle does not include it. The streamable-HTTP entry (`src/http.ts`) loads only `hono/ws` through `@hono/node-server`, as part of the SDK's Streamable HTTP server transport.

## [0.9.0] - 2026-11-12

### Added
- A streamable-HTTP entry point for self-hosting: `npm run start:http`, or the `ynab-mcp-server-http` command, serves the same tools as the stdio server, statelessly, at `POST /mcp`, with `GET /healthz` beside it, on `YNAB_MCP_HOST`/`PORT` (default `127.0.0.1:3000`). One YNAB client is shared across requests. It has no authentication of its own, so run it on a private network or behind an authenticating proxy; it warns at startup when bound to a non-loopback address with the write tools on. Against DNS rebinding, `/mcp` refuses requests whose `Origin` is not in `YNAB_MCP_ALLOWED_ORIGINS` (empty by default) and, on a loopback address, requests whose `Host` is not `localhost`, `127.0.0.1`, `[::1]` or listed in `YNAB_MCP_ALLOWED_HOSTS` (for a reverse proxy on the same machine that forwards `Host`). Allowed origins are compared by scheme, host and port, so a trailing slash in an entry is ignored. See [Self-hosted: streamable HTTP](./README.md#self-hosted-streamable-http).
- `npm run cf-access` (`scripts/cloudflare-access.mjs`) sets up Cloudflare Access sign-in for the Worker through the Cloudflare API: `inspect` shows the current setup, `apply` creates or updates the Access application with an Allow policy for one email and Managed OAuth limited to the given redirect URIs, and `rollback` undoes an `apply` from the backup it saved. `apply` and `rollback` only print their requests unless given `--yes`. It runs from a checkout and is not part of the npm package. DEPLOY.md also documents Worker-level Access, which protects the `workers.dev` address without a custom domain. See [DEPLOY.md](./DEPLOY.md#setup-script).

### Fixed
- `ynab_get_transactions` returns transactions newest first, so `limit` (default 100) keeps the most recent rows. The tool used to apply `limit` to the order YNAB returned without sorting, so when that order is oldest first a call without `sinceDate` returned the plan's oldest transactions.
- `ynab_update_transaction` and `ynab_create_transaction` clear the flag when `flagColor` is an empty string, as documented. They used to send `flag_color: ""`, which YNAB rejects; they now send `null`.

## [0.8.0] - 2026-11-02

### Added
- The Worker can sign MCP clients in through [Cloudflare Access](https://developers.cloudflare.com/cloudflare-one/policies/access/) in place of GitHub. With `CF_ACCESS_TEAM_DOMAIN`, `CF_ACCESS_AUD` and `CF_ACCESS_ALLOWED_EMAIL` set, it serves only `/mcp`, and only to a request whose `Cf-Access-Jwt-Assertion` token is signed by the team, issued for the application, unexpired and for that email. Any other identity gets a 403, including service tokens, which carry no email. A partial Access configuration, or `ALLOWED_REDIRECT_URIS` set alongside it, answers every request with a 500 rather than falling back to GitHub sign-in. See [DEPLOY.md](./DEPLOY.md#cloudflare-access).

### Changed
- GitHub sign-in answers with a 500 naming a missing `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` or `ALLOWED_GITHUB_LOGIN`, instead of sending GitHub an undefined client ID or failing after the GitHub round trip.

### Security
- Updated the locked `undici` from 7.29.1 to 7.30.1 in response to GHSA-xjj6-f33q-929c (denial of service via unhandled error on excessive content-encodings). `miniflare` (through `wrangler`) pins `undici` to an exact vulnerable version, so a top-level npm `overrides` entry lifts it to the patched release (a `miniflare`-scoped override fails on npm 10; `miniflare` is still the only package that pulls in `undici`). Neither server was exposed: `undici` is a development-only dependency of the local Worker tooling.
- Updated the locked `body-parser` from 2.3.0 to 2.4.0 in response to GHSA-27r3-jxmh-p828 (denial of service via trailing bytes after a compressed request body); its updated `qs` dependency range also moved the locked `qs` from 6.16.0 to 6.17.1. Neither server was exposed: the stdio server (`src/index.ts`) uses only the stdio transport and never loads `express` or `body-parser` from `@modelcontextprotocol/sdk`, and the Worker bundle (`src/worker/`, `@modelcontextprotocol/server`) does not include `body-parser`.
- Updated the locked `@hono/node-server` from 2.1.1 to 2.1.5 in response to GHSA-rmxm-3fg6-px4f (`serveStatic` double-decodes the request path). Neither server was exposed: the stdio server (`src/index.ts`) uses only the stdio transport and never loads `@hono/node-server`, which `@modelcontextprotocol/sdk` imports only from its Streamable HTTP server transport, and the Worker bundle does not include it.

## [0.7.2] - 2026-10-31

### Security
- Updated the locked `fast-uri` from 3.1.8 to 3.1.9 in response to GHSA-wjr9-j795-jxcr (host confusion via unchecked WHATWG host canonicalization). Neither server was exposed: the stdio server (`src/index.ts`) reaches `fast-uri` only through `ajv` in `@modelcontextprotocol/sdk`, which it uses only to validate elicitation responses, and it never sends elicitation requests; the Worker (`src/worker/mcp.ts`) uses `@modelcontextprotocol/server` and does not depend on `fast-uri`.

## [0.7.1] - 2026-10-23

### Security
- Updated the locked `zod` from 4.6.5 to 4.6.7 in response to GHSA-mrhx-c7xc-m3w5 (memory exhaustion while collecting issues for a large array without a length limit). Both servers validate tool input with `zod`, and the stdio server has inputs such as `accountIds` and `subtransactions` whose schemas have no maximum length. The Worker additionally limits request bodies to 1 MiB and nested tool inputs to 10,000 elements, after GitHub OAuth.
- Updated the locked `ip-address` from 10.7.2 to 10.7.4 in response to GHSA-rxp7-6hxx-x8q5 (quadratic-time zone identifier match in `Address6`). Neither server was exposed: it is only a transitive dependency of `express-rate-limit` under `@modelcontextprotocol/sdk`, and neither server uses `express-rate-limit`.
- Updated the locked `@vitest/mocker` (with `vitest` and its packages) from 4.1.11 to 4.1.12 in response to GHSA-qxg6-89mg-rqv8 and GHSA-xp26-3454-mjgp. Neither server was exposed: it is a development-only dependency.

## [0.7.0] - 2026-10-23

### Security
- Updated the locked `hono` from 4.13.8 to 4.13.13 in response to GHSA-5r4p-p66f-jhc7 (`serveStatic` double-decodes the request path) and `vite` from 7.3.6 to 7.3.7 in response to the bundled `launch-editor` advisories GHSA-698v-4r3x-3vcv, GHSA-587h-7wmj-h5pm and GHSA-r825-w8mm-5pxw. Neither server was exposed: `hono` is only a transitive dependency of `@modelcontextprotocol/sdk` and nothing imports `serveStatic`, and `vite` is a development-only dependency of `vitest`. The Worker bundle is unchanged.

### Added
- `ynab_detect_recurring` finds recurring outflows (subscriptions, bills, memberships) in transaction history, whether or not they are scheduled in YNAB. It groups a payee's outflows by similar amount (`amountTolerancePct`, default 10), adds up charges in a group that fall on the same date, and reports a group charged on at least `minOccurrences` dates (default 3) whose spacing fits a weekly, biweekly, monthly, quarterly or yearly cadence. Each result has `payee_name`, `category_name`, `cadence`, `occurrences` (billing dates), `charges` (every charge, which can be more than `occurrences` when one date has several), `typical_amount` (median), `latest_amount`, `annual_cost` (`latest_amount` × charges per year), `first_date`, `last_date`, `next_expected_date`, `possibly_lapsed` and `already_scheduled` (matched by payee name only); the response adds `annual_cost_active` over the ones not lapsed. It reads outflows the way the spending reports do (splits through their subtransactions, transfers and inflows excluded, so loan and mortgage payments are not included and refunds are not netted), treats payee names that differ only in case or spacing as one payee, and defaults `sinceDate` to 365 days ago, all in one transactions request. It is a heuristic.
- `ynab_spending_by_category` and `ynab_spending_by_payee` take `monthly: true`, which adds `months`, `full_month_count`, `last_full_month` and `change_compares` to the response, and to each row `monthly_totals` (spend per calendar month, aligned with `months`, zero for months without spending), `average_monthly` (mean over the full months) and `change_pct` (the last full month against the mean of the earlier full months). A month only partly in the range, or not over yet (the current month and any later one), is listed but left out of both figures. The range is `sinceDate` when given, otherwise the last `months` calendar months (default 6), and `untilDate` defaults to today; a range over 24 months is rejected. Splits and transfers are handled as in the plain reports, so transfers between accounts are excluded, and totals are gross outflows (refunds aren't netted). Without the option (or with `monthly: false`), the response is unchanged and `months` is ignored.
- `ynab_plan_summary` accepts `budgetVsActuals`. With `true`, the response adds a `budget_vs_actuals` block comparing assigned with actual spending for the month: `budgeted`, `activity`, `balance`, `variance` (budgeted plus activity; below zero means more was spent than assigned) and `percent_used` (spent as a percentage of budgeted, `null` when nothing was assigned) for each visible category, subtotalled per category group (in the order YNAB lists them) and in `totals`. Credit Card Payments is listed as its own group but left out of `totals`, because its activity is card spending moving in minus payments going out. YNAB's internal Inflow: Ready to Assign category is skipped, because the month endpoint returns it with the month's income as its activity; other internal categories, such as Uncategorized, are listed and counted when they have activity. Without the option, or with `budgetVsActuals: false`, the response is unchanged.
- `ynab_balance_forecast` projects the combined balance of your accounts over the next `days` (default 30, max 365, from today in UTC) from scheduled transactions only. It returns the starting balance, the scheduled events, the end-of-day running balance, the lowest point and the ending balance, from two requests plus the plan's cached currency settings. `accountIds` picks the accounts (at least one); the default is every open on-budget account. `limit` caps the events (default 100, `0` leaves them out) and `events_truncated` says when it did; `event_count`, the running balance, low point and ending balance always cover every event. Transfers between two included accounts, credit card payments among them, net to zero; a transfer to an account outside the forecast counts as money leaving, and one from such an account as money arriving, under the payee `Transfer : <that account>`. Scheduled splits are counted leg by leg. A month-based schedule keeps its day of the month (taken from `date_first`) after YNAB moves `date_next` to a short month's last day, and an occurrence whose date has passed but that YNAB has not entered yet counts on the forecast's first day, marked `overdue: true` with its `scheduled_date`; `overdue_schedules` gives each such schedule's `count` and `oldest_date`. A twice-a-month schedule is anchored on `date_first`: when `date_next` is the second date of a pair, both dates are known; otherwise the second is approximated as 15 days after the first and marked `approximate`. Frequencies the tool does not know are listed under `unsupported_schedules` rather than guessed.

### Changed
- The descriptions of `ynab_cash_flow` and `ynab_list_scheduled_transactions` point to `ynab_balance_forecast` for a projected balance.
- `ynab_list_scheduled_transactions`'s description now says it lists the scheduled transactions set up in YNAB, and also points to `ynab_detect_recurring` for recurring charges in transaction history.
- `ynab_spending_by_category` and `ynab_spending_by_payee` descriptions say their totals are gross outflows: refunds and other inflows aren't netted, so they can differ from a category's activity in YNAB.
- A plan's currency settings are read from YNAB once per API client and plan instead of on every tool call that returns amounts, saving one request per call after the first. A failed read still falls back to 2 decimal places and is retried on the next call. The `last-used` and `default` plan aliases are read every time. The stdio server keeps the settings until it restarts; the Worker builds a new client for each request.

### Removed
- The deprecated tool aliases are gone, as announced in 0.6.0: `ynab_list_budgets` (use `ynab_list_plans`), `ynab_budget_summary` (use `ynab_plan_summary`), `ynab_get_unapproved_transactions` (use `ynab_get_transactions` with `type: "unapproved"`; it returns up to 100 rows by default, accepts `limit` up to 1000 for more, and reports `total_available` so callers can check whether the returned list is complete) and `ynab_approve_transaction` (use `ynab_bulk_approve_transactions` with a one-element `transactionIds`). The `budgetId` parameter and `YNAB_BUDGET_ID` are still accepted.

## [0.6.0] - 2026-10-21

### Security
- Updated `@modelcontextprotocol/server` (the Worker's MCP SDK) from 2.0.0 to 2.3.1 in response to GHSA-jm63-cq47-j5jp (shared transport or server instances could deliver one HTTP client's messages to another), GHSA-46jr-4wx8-v453 (one HTTP request could exhaust memory during validation) and GHSA-rvq5-wwqv-78pq (SDK bearer authentication accepted tokens issued for another service). The Worker was not exposed to the first or third issue: it builds a new server for every request, and its OAuth provider validates access tokens before the MCP handler instead of using the SDK's bearer authentication. To enable the validation-exhaustion safeguards, the Worker now limits MCP request bodies to 1 MiB and tool inputs to 10,000 elements. The single-client stdio entry uses `@modelcontextprotocol/sdk` 1.32.1 rather than the affected HTTP server package and has no HTTP body or bearer-authentication path.

### Added
- `ynab_get_transactions` can search: `untilDate`, `payeeContains`, `memoContains`, `minAmount`, `maxAmount` and `direction` filter the rows, and any of them (or `totalsOnly: true`) adds a `totals` block with `count`, `inflow`, `outflow` and `net` over every match, unaffected by `limit`; transfers between accounts count. `totalsOnly` returns just the totals. Without `categoryId` or `payeeId`, split transactions are matched leg by leg, and the totals count only the matching legs. With `categoryId` or `payeeId`, rows are matched as YNAB returns them, so a split's parent row in the payee listing counts at its full amount. When the `payeeId` listing returns both a split and some of its legs, a matching split is counted once, through its parent row. Without these options (or with only `direction: "any"` or `totalsOnly: false`), no rows are filtered out and no totals are returned.
- `ynab_get_transactions` rows that are split legs listed on their own (from the `categoryId` and `payeeId` listings) carry `parent_transaction_id`.
- The Worker logs a warning with GitHub's `error` and `error_description` when the GitHub OAuth token exchange fails, adding the HTTP status for non-2xx responses and logging the status with `unknown` for malformed responses. The code, state and secrets are never logged.

### Changed
- Clarified the descriptions of `ynab_update_category_budget` (points to `ynab_move_money` for moving money), `ynab_get_transactions` (account, category and payee filters are mutually exclusive), `ynab_list_months` (raw month list; points to `ynab_cash_flow`) and `ynab_autobudget_plan` (how it differs from `ynab_auto_assign` with `dryRun`).
- `ynab_bulk_approve_transactions` accepts `approved` (default `true`); `false` un-approves the listed transactions.
- `ynab_get_transactions` rows also include `transfer_transaction_id`, `matched_transaction_id` and `import_id`.
- `ynab_get_unapproved_transactions` is now an alias of `ynab_get_transactions` with `type: "unapproved"` and no row limit. Its rows now also carry `cleared` and `flag_color`, and the response adds `total_available`.
- `ynab_approve_transaction` is now an alias of `ynab_bulk_approve_transactions` for a single transaction. It no longer reads the transaction before updating it, and returns the bulk response (`approved_count` when approving or `unapproved_count` when un-approving, plus a `transactions` list) instead of a top-level `transactionId`.

### Deprecated
- The tool aliases `ynab_list_budgets`, `ynab_budget_summary`, `ynab_get_unapproved_transactions` and `ynab_approve_transaction` are deprecated and their descriptions now say `Deprecated alias of <tool>; use that instead`. They will be removed in the release after 0.6.0. Use `ynab_list_plans`, `ynab_plan_summary`, `ynab_get_transactions` and `ynab_bulk_approve_transactions`.

### Fixed
- Non-JSON or invalid-shape responses from GitHub's token endpoint now show the sign-in failure page instead of raising an unhandled Worker exception.

## [0.5.0] - 2026-10-18

### Security
- Updated `@modelcontextprotocol/sdk` from 1.30.0 to 1.32.1, which fixes a high-severity advisory in which the SDK's OAuth client could send credentials to an authorization server chosen by the MCP server (fixed upstream in 1.31.0). The lockfile also resolves the development-only dependencies `sharp` to 0.35.5 (librsvg CVE-2026-96889) and `shell-quote` to 1.12.0 (`quote()` command injection), neither of which ships in the npm package.

### Added
- `ynab_suggest_categories` learns a personal prior from the plan's own categorized outflows on each request. This is a naive-Bayes classifier over payee and bank-import name tokens, the account, and an amount bucket. When training history spans at least two categories, a pick at probability 0.9 or higher is returned as `suggested` with `source: "personal_prior"` and no model call. Name tokens never seen in training are ignored. Lower picks only rank, under each model row's new `personal_prior.ranking`. The response reports the prior's training size under `personal_prior`.
- Optional `YNAB_AI_TYPICAL_PAYEES=true` setting (stdio and Worker) that adds each eligible category's most frequent payee names to the model request as `typical_payees`, reported by the new `typical_payees_sent` response field. It is off by default because it discloses aggregated payee history to TypeSafe.
- [Evaluating categorization and local decision models](docs/local-decision-model.md): how to build a labeled set from your own history, measure baselines, and evaluate a local decision model that speaks the same request shape.
- Optional auto-budget service in the Cloudflare Worker, run by the existing hourly cron trigger. It keeps a D1 mirror of transactions and accounts with delta requests, records shadow decisions in an audit log, and sends immediate alerts and a daily digest through Pushover. This version never writes to YNAB; `YNAB_READ_ONLY` keeps it in shadow mode. Off unless `AUTOBUDGET_MODE` and an `AUTOBUDGET_DB` binding are set; see DEPLOY.md for its alert policy and setup.
- Worker-only MCP tools `ynab_autobudget_status`, `ynab_autobudget_plan` (dry run) and `ynab_autobudget_pause`, served when `AUTOBUDGET_DB` is bound.

### Changed
- `ynab_suggest_categories` now routes rows to exact-payee history, then the personal prior, then the model.
- The exact-payee history rule suggests from a single prior row when every exact-payee row agrees (it needed three).
- Disagreeing exact-payee history no longer goes to the model. The row is `needs_review` with source `history_rule`, proposing the most recently used category, with the others as `top_alternatives` carrying `history_count` and `probability: null`.
- History summaries add `reference_category_id`: the last-used category for exact-payee history, or the plurality for similar-name history. Agreement and `conflict` are now judged against it; `dominant_category_id` is still reported.
- Model answers are never `suggested`. Every answer naming a category is `needs_review`; only an explicit model abstention is `left_uncategorized`. Review thresholds are stored per pinned model and the current model's is 0, matching that behavior. The response's `thresholds.suggested_at_or_above` is now `null`, and new fields report the model, history-rule floor and personal-prior settings.

### Fixed
- When `YNAB_PLAN_ID` names a plan the token cannot access, calls that rely on it now say so and list the plans the token can see, instead of failing with YNAB's bare "Resource not found".

## [0.4.2] - 2026-10-14

### Security
- Fixed [GHSA-rf2m-h377-hhmg](https://github.com/calebl/ynab-mcp-server/security/advisories/GHSA-rf2m-h377-hhmg) (moderate) in the npm package's stdio server, which ignored `YNAB_READ_ONLY` in versions 0.2.0 to 0.4.1, so write tools were exposed even when read-only mode was set. Cloudflare Worker deployments already honored the setting. One shared parser now reads the value case-insensitively for both the stdio server and the Worker, the stdio startup line reports "(read-only)" when it applies, and the README documents the setting for both.

### Fixed
- Amounts keep the precision of the plan's currency, such as three decimals for Kuwaiti dinar, instead of always rounding to two. Inflows and outflows now round the same way.

## [0.4.1] - 2026-10-04

### Security
- Fixed [GHSA-h64q-xp38-pgwr](https://github.com/calebl/ynab-mcp-server/security/advisories/GHSA-h64q-xp38-pgwr) (high) in the Cloudflare Worker deployment, versions 0.2.0 to 0.4.0. A crafted link could make the Worker issue an MCP grant to an attacker-registered redirect URI. Every sign-in now stops at an approval page that shows the client's name and the full redirect URI. The pending request is stored server-side, bound to the browser session, and no longer trusted from the OAuth `state`. The npm package does not include the Worker and was not affected.

### Added
- Optional `ALLOWED_REDIRECT_URIS` Worker setting that restricts which exact callback URIs can receive grants. Loopback redirects stay allowed. It can be set as a plain var or a secret.

### Changed
- `ynab_suggest_categories` falls back to categorization history from payees with similar names when a payee has no history of its own, such as names a bank feed has truncated. Exact-payee history still takes precedence.
- Updated vulnerable development dependencies and dropped end-of-life Node.js 23 from the supported engines.

## [0.4.0] - 2026-10-02

### Added
- Added `ynab_apply_category_suggestions` for explicit, guarded bulk application with dry-run and undo manifests.
- `ynab_create_transaction` and `ynab_update_transaction` accept `subtransactions` to split a transaction, in the same shape transaction listings return. Update refuses to re-split an already-split transaction, which YNAB does not support.

## [0.3.0] - 2026-09-20

### Added
- Added the opt-in read-only `ynab_suggest_categories` preview tool with TypeSafe Jev eligibility rules and skip summaries.
- Added MCP tool annotations.
- Added plan-named tools `ynab_list_plans` and `ynab_plan_summary` with `planId` and `YNAB_PLAN_ID`.

### Changed
- Upgraded the `ynab` SDK from 2.10 to 4.5, including its budget-to-plan internal rename.
- Reported tool failures as MCP error results and restored field descriptions in advertised schemas.
- Used YNAB enums for create-transaction cleared/flagColor values, including reconciled and flag clearing.
- Tightened input validation, allowed null optional inputs, and pinned the MCP inspector dev dependency.

### Deprecated
- `ynab_list_budgets`, `ynab_budget_summary`, `budgetId`, and `YNAB_BUDGET_ID` remain accepted aliases. `YNAB_BUDGET_ID` is deprecated and still accepted, with no removal date stated.

### Fixed
- Fixed transaction-listing filter argument order after the SDK upgrade.
- Accepted empty or null `transactionIds`.

## [0.2.1] - 2026-09-17

### Changed
- Verified compatibility across Node.js 22, 24, and 26 in the CI matrix. Node.js 22 reaches end of life on April 30, 2027, and Node.js 24 reaches end of life on April 30, 2028, according to the Node.js release schedule.
- Bumped `@types/node` to the Node.js 22 line.
- Credited the 0.2.0 release contributors by GitHub username and profile URL.

## [0.2.0] - 2026-09-17

### Added
- Added money movement, auto-assignment, spending-by-category and spending-by-payee reporting, and cash-flow reporting tools.
- Added account and category name matching for transaction creation, including near-miss feedback and matched-name echoes.
- Added a Cloudflare Worker remote entry point with GitHub OAuth and a read-only deployment mode.
- Added tools for listing categories, accounts, scheduled transactions, months, payees and transactions, importing transactions, bulk approval, and transaction updates/deletion.
- Added split-transaction category exposure and improved budget summaries.

### Changed
- **Breaking:** all tool names now carry the `ynab_` prefix; clients must update tool references.
- **Breaking:** upgraded to Zod 4 and MCP SDK 1.30; integrations should verify schemas and SDK compatibility.
- **Breaking:** transaction creation now supports (and may resolve) account/category names, while monetary inputs and outputs consistently use plain currency amounts rather than milliunits.
- **Breaking:** the remote Worker requires Cloudflare and GitHub OAuth configuration; local stdio remains available.
- Improved error handling so failures are returned consistently through the protocol.

### Fixed
- Excluded transfers from spending reports and categorization reminders.
- npm publishing now uses npm Trusted Publishing (OIDC) and staged publishing: the maintainer reviews with `npm stage list` and promotes with `npm stage approve` (2FA). The package does not become public until approval.
- Categorization reminders now focus on the current month and run at a randomized hour.

## [0.1.2] - 2025-04-21

### Added
- New `ApproveTransaction` tool for approving existing transactions in YNAB
  - Can approve/unapprove transactions by ID
  - Works in conjunction with GetUnapprovedTransactions tool
  - Preserves existing transaction data when updating approval status
- Added Cursor rules for YNAB API development
  - New `.cursor/rules/ynabapi.mdc` file
  - Provides guidance for working with YNAB types and API endpoints
  - Helps maintain consistency in tool development

### Changed
- Updated project structure documentation to include `.cursor/rules` directory
- Enhanced README with documentation for the new ApproveTransaction tool 