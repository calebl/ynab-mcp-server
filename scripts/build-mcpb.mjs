#!/usr/bin/env node
// Builds the Claude Desktop extension (MCP Bundle, .mcpb) from a fresh `npm run build`.
//
//   npm run pack:mcpb            -> build/ynab-mcp-server-<version>.mcpb
//
// Steps: stage dist/, package files and mcpb/manifest.json in build/mcpb/,
// fill the manifest's tool list from the registry, install production
// dependencies only, then validate and pack with the official mcpb CLI.
// Nothing is published; the bundle is attached to a draft GitHub release by a
// manual run of .github/workflows/mcpb.yml before it is published (see RELEASING.md).
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

// Pinned so a bundle is reproducible; bump deliberately.
const MCPB_CLI = "@anthropic-ai/mcpb@2.1.2";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const buildDir = join(root, "build");
const stage = join(buildDir, "mcpb");

const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const manifest = JSON.parse(readFileSync(join(root, "mcpb", "manifest.json"), "utf8"));

function fail(message) {
  console.error(`build-mcpb: ${message}`);
  process.exit(1);
}

if (manifest.version !== pkg.version) {
  fail(`mcpb/manifest.json version ${manifest.version} does not match package.json version ${pkg.version}`);
}
if (!existsSync(join(root, "dist", "index.js"))) {
  fail("dist/index.js is missing; run `npm run build` first (`npm run pack:mcpb` does this for you)");
}

// List the tools from the registry so the manifest never drifts from the code.
// Which of them a user actually gets depends on read-only mode and other settings,
// hence tools_generated: true in the manifest.
const registry = await import(pathToFileURL(join(root, "dist", "registry.js")).href);
manifest.tools = registry.tools.map(({ module }) => ({
  name: module.name,
  description: firstSentence(module.description),
}));

function firstSentence(text) {
  const match = text.match(/^.*?[.!?](?=\s|$)/s);
  return (match ? match[0] : text).replace(/\s+/g, " ").trim();
}

rmSync(stage, { recursive: true, force: true });
mkdirSync(stage, { recursive: true });

cpSync(join(root, "dist"), join(stage, "dist"), { recursive: true });
for (const file of ["package.json", "package-lock.json", ".npmrc", "LICENSE", "README.md"]) {
  if (existsSync(join(root, file))) cpSync(join(root, file), join(stage, file));
}
if (existsSync(join(root, "mcpb", "icon.png"))) {
  cpSync(join(root, "mcpb", "icon.png"), join(stage, "icon.png"));
  manifest.icon = "icon.png";
}
writeFileSync(join(stage, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);

const run = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, stdio: "inherit", shell: process.platform === "win32" });

// Production dependencies only. --ignore-scripts skips `prepare`, which would rebuild
// from sources that are deliberately not in the bundle.
run("npm", ["ci", "--omit=dev", "--ignore-scripts", "--no-audit", "--no-fund"], stage);
// .npmrc is only for that install. A local one can hold a registry token, so it never goes in the bundle.
rmSync(join(stage, ".npmrc"), { force: true });

const output = join(buildDir, `${pkg.name}-${pkg.version}.mcpb`);
rmSync(output, { force: true });
run("npx", ["--yes", MCPB_CLI, "validate", join(stage, "manifest.json")], root);
run("npx", ["--yes", MCPB_CLI, "pack", stage, output], root);

const sha256 = createHash("sha256").update(readFileSync(output)).digest("hex");
const sizeMb = (statSync(output).size / 1024 / 1024).toFixed(1);
console.log(`\nBuilt ${output} (${sizeMb} MB)\nsha256 ${sha256}`);
