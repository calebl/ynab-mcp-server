# Releasing

A release goes out in four places, in this order:

1. **Claude Desktop extension** — `ynab-mcp-server-<version>.mcpb`, attached to the draft GitHub release by `.github/workflows/prepare-release.yml` before it is published.
2. **npm** — the `ynab-mcp-server` package, staged by `.github/workflows/publish.yml` when the release is published, and approved by the maintainer.
3. **MCP Registry** — the entry `io.github.calebl/ynab-mcp-server` at <https://registry.modelcontextprotocol.io>, published by hand with `.github/workflows/publish-mcp-registry.yml` once the npm version is live.
4. **Claude Code plugin** — `plugins/ynab-mcp-server/`, whose pinned npm version is moved by a small pull request once the npm version is live.

## One-time setup

Configure a Trusted Publisher on npmjs.com for `ynab-mcp-server`, pointing at GitHub repository `calebl/ynab-mcp-server` and the exact workflow filename `.github/workflows/publish.yml` (the filename must match exactly); under Allowed actions select only `npm stage publish`.

## 1. Prepare the release pull request

Bump the version to the same value in every place that carries it, except the Claude Code plugin in `plugins/ynab-mcp-server/`, which moves only after npm serves the release (step 4):

- `package.json` (`version`) and `package-lock.json` (`npm version <new> --no-git-tag-version` does both)
- `src/worker/mcp.ts` (the Worker's reported version) and `src/tests/worker.test.ts`; the stdio server reads its version, for MCP clients and `--version`, from `package.json`
- `src/worker/demo/server.ts`: `DEMO_VERSION`, the public demo Worker's reported version
- `server.json`: the top-level `version` **and** `packages[0].version`
- `mcpb/manifest.json`: `version`

Update `CHANGELOG.md`: move the `## [Unreleased]` entries under a new `## [<version>] - <date>` heading, which *Prepare release* (step 2) copies into the release notes. `src/tests/releaseMetadata.test.ts` fails unless both versions in `server.json`, the extension manifest's version and both Workers' versions match `package.json`, and `npm run pack:mcpb` refuses to build when the manifest's version differs.

Merge to `main`.

## 2. Prepare and publish the GitHub release

This repository has GitHub's *immutable releases* setting on: once a release is published, its assets and tag are locked, and GitHub refuses any upload to it (`HTTP 422: Cannot upload assets to an immutable release`), from a workflow or from `gh release upload`. So the `.mcpb` bundle goes on the release while it is still a draft. (0.13.1 was published first, and has no bundle for that reason.)

1. **Prepare the draft.** Actions → *Prepare release* → *Run workflow*, on `main` (the *ref* input defaults to `main`; it takes a branch or a full commit SHA on `main`). The workflow:
   - reads the version from `package.json`, and stops if the tag (the bare version, `0.13.0`, no `v` prefix) already exists;
   - runs the tests and builds the bundle with `npm run pack:mcpb`, which refuses to build when `mcpb/manifest.json`'s version differs;
   - creates a **draft** release for that tag, pointing at that commit, with `ynab-mcp-server-<version>.mcpb` attached and the notes taken from the version's `CHANGELOG.md` section, ending with the star line below. If `CHANGELOG.md` has no section for the version, the draft gets only the star line and the run shows a warning: write the notes in the draft before publishing. Its run summary gives the bundle's SHA-256.

   A draft is visible only to people with push access, and the tag doesn't exist until the release is published. Running the workflow again for the same version while the release is a draft rebuilds the bundle, replaces it and moves the draft to the new commit; it leaves the notes alone.
2. **Review the draft** under Releases: the tag and target commit, the notes, and the attached `ynab-mcp-server-<version>.mcpb`. The notes should end with this line:

   > If this server helps you, a star on GitHub helps others find it.

3. **Press *Publish release*.** Publishing creates the tag and starts two workflows:
   - **Publish** stages the package on npm. It is not public yet: run `npm stage list`, review it, and `npm stage approve` with 2FA.
   - **Claude Desktop extension** checks that the release carries its bundle, built from the tag's commit (*Prepare release* names that commit in the asset's label), and fails, saying so, if it doesn't. Only on a release that isn't immutable does it still attach a missing bundle, built from the tag.

Anyone can then download the bundle from the release and open it in Claude Desktop to install the server, entering their YNAB token in the extension's settings.

To build the bundle by hand, for example to try it before a release:

```bash
npm ci
npm run pack:mcpb                       # -> build/ynab-mcp-server-<version>.mcpb, prints its sha256
```

To attach a hand-built bundle, do it while the release is still a draft (`gh release upload <tag> build/ynab-mcp-server-<version>.mcpb --clobber`, or drag it into the draft's assets on GitHub). After publishing, an immutable release takes no new asset: the only fix is a new version.

The bundle contains `dist/`, the production `node_modules`, `package.json`, `README.md`, `LICENSE` and the manifest. Its source manifest is `mcpb/manifest.json`; the build fills in the tool list from `src/registry.ts`. Put a square `mcpb/icon.png` (512×512 works well) in place to give the extension an icon. To try a bundle, open it in Claude Desktop (Settings → Extensions, or double-click the file).

## 3. Publish to the MCP Registry

The registry checks that the npm package at that version has `"mcpName": "io.github.calebl/ynab-mcp-server"` in its `package.json`, so this step comes after `npm stage approve`. (It is also why `mcpName` must ship in an npm release before the first registry publish: 0.12.0 and earlier don't have it.)

**With GitHub Actions (recommended).** Actions → *Publish to MCP Registry* → *Run workflow*, with the release tag. The workflow:

1. checks that the tag, `package.json`, `server.json` and the live npm package agree, and stops if npm doesn't serve that version yet;
2. by default adds the release's `.mcpb` file to the entry, with its SHA-256, so registry-aware clients can offer a one-click install (untick *include_mcpb* to list only the npm package). If the release has no bundle, as 0.13.1 has none, it stops before publishing anything and says to run it again with *include_mcpb* unticked;
3. logs in with GitHub OIDC, which proves ownership of the `io.github.calebl/` namespace without a secret, and runs `mcp-publisher publish`.

It installs the `mcp-publisher` release pinned by `MCP_PUBLISHER_VERSION` in the workflow (now `v1.8.26`) and checks the download's Sigstore signature with cosign before running it, so only a file built by the registry's own release workflow for that tag runs with the job's OIDC token. To upgrade, change that tag on purpose; the workflow doesn't follow "latest".

**From your machine.**

```bash
# brew install mcp-publisher, or download a binary from
# https://github.com/modelcontextprotocol/registry/releases
mcp-publisher login github     # device-code sign-in as calebl
mcp-publisher publish          # reads ./server.json
```

Check the result:

```bash
curl -s "https://registry.modelcontextprotocol.io/v0.1/servers?search=io.github.calebl/ynab-mcp-server" | jq
```

To check `server.json` without publishing, the registry has a validation endpoint (CI runs it on every pull request):

```bash
curl -s -X POST https://registry.modelcontextprotocol.io/v0.1/validate \
  -H 'content-type: application/json' --data-binary @server.json
```

To change what the registry shows, such as the description or the settings, change `server.json` and publish it with the next release.

## 4. Move the Claude Code plugin to the new version

The plugin in `plugins/ynab-mcp-server/` runs `npx -y ynab-mcp-server@<version>`, pinned to an exact version, as Anthropic's plugin directory requires. Once `npm view ynab-mcp-server version` prints the new version, open a pull request that sets both `version` and the `@<version>` in `args` in `plugins/ynab-mcp-server/.claude-plugin/plugin.json` to it (and the version named in the README's *Claude Code plugin* section and in `plugins/ynab-mcp-server/README.md`). Not before: a pin to a version npm doesn't serve yet would stop the server from starting for everyone who installs or updates the plugin. `src/tests/releaseMetadata.test.ts` checks that the two values agree and are never ahead of `package.json`. Plugin users don't get the new version by themselves: Claude Code leaves auto-update off by default for marketplaces outside Anthropic's own, so they update from `/plugin` (**Marketplaces** → `ynab-mcp-server` → **Update marketplace**) or with `claude plugin update ynab-mcp-server@ynab-mcp-server`, unless they turned auto-update on for this marketplace. The plugin's README says how. Mention the update in the release notes.
