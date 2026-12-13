# Security policy

This server holds a YNAB token that can read, and with write tools turned on
change, someone's budget, so security reports are welcome and handled first.

## Reporting a vulnerability

Please report it privately through GitHub's
[private vulnerability reporting](https://github.com/calebl/ynab-mcp-server/security/advisories/new)
(the **Report a vulnerability** button on the repository's
[Security tab](https://github.com/calebl/ynab-mcp-server/security)).
Please don't open a public issue or pull request for it.

Include what you can of:

- which way of running it is affected: the stdio server, the HTTP server, the
  Cloudflare Worker (GitHub sign-in or Cloudflare Access), the Claude Desktop
  extension or the Claude Code plugin;
- the version or commit;
- the steps to reproduce it, and what an attacker gains.

We follow up in the advisory, and credit you there unless you'd rather not
be named.

## Never share a YNAB token

Never put a YNAB Personal Access Token in an issue, a pull request, a
discussion, a log or a screenshot, not even an expired one. Replace it with
`your-token`. If a token was exposed, revoke it in YNAB under
**Account Settings → Developer Settings** and create a new one.

## Supported versions

Security fixes ship fast, in a new release on npm. Older versions don't get
backports, so please upgrade to the latest release.

## Out of scope

- YNAB's own API, apps and official MCP server. Report those to YNAB.
- Problems that need an attacker who already controls your machine, your
  MCP client or your Cloudflare account.
- A deployment that turns off a default on purpose, such as setting
  `YNAB_READ_ONLY=false` or binding the HTTP server to a public address
  without a proxy in front, unless the server fails to warn or behave as
  documented.
