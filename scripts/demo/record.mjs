#!/usr/bin/env node
// Rebuilds the demo in docs/demo from the real server.
//
//   npm run build
//   node scripts/demo/record.mjs            # print the demo, then render GIF + PNGs
//   node scripts/demo/record.mjs --no-render  # print only
//   node scripts/demo/record.mjs --out <dir> --mp4  # render elsewhere, with an MP4 too
//
// It starts the built server (dist/index.js) over stdio with the MCP SDK's
// client, exactly as an MCP client would, and asks it four questions. The
// server is unchanged: a preload (mock-ynab.mjs) answers its YNAB API
// requests from a made-up plan (sample-plan.mjs), so no YNAB account or
// network is needed. The server runs in its default read-only mode.
//
// Rendering uses Playwright's Chromium and ffmpeg. Each frame is the same
// text the script prints to the terminal, drawn as a terminal window.

import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { SAMPLE_PLAN_ID } from "./sample-plan.mjs";

const here = fileURLToPath(new URL(".", import.meta.url));
const root = resolve(here, "../..");
const args = process.argv.slice(2);
const render = !args.includes("--no-render");
const mp4 = args.includes("--mp4");
const outIndex = args.indexOf("--out");
const outDir = resolve(outIndex >= 0 ? args[outIndex + 1] : join(root, "docs/demo"));
const serverEntry = join(root, "dist/index.js");

const BANNER = " SAMPLE DATA ";
const BANNER_TEXT = " Made-up plan, served by a local mock of the YNAB API. Not a real budget.";

const SCENES = [
  {
    key: "spending-trends",
    question: "Where is my money going, and what is climbing?",
    tool: "ynab_spending_by_category",
    arguments: { monthly: true, months: 4, limit: 6 },
    format: formatSpending,
  },
  {
    key: "recurring",
    question: "What am I paying for on repeat?",
    tool: "ynab_detect_recurring",
    arguments: {},
    format: formatRecurring,
  },
  {
    key: "forecast",
    question: "Will my balance dip before the next paycheck?",
    tool: "ynab_balance_forecast",
    arguments: { days: 30 },
    format: formatForecast,
  },
  {
    key: "cash-flow",
    question: "Am I spending less than I earn?",
    tool: "ynab_cash_flow",
    arguments: { months: 6 },
    format: formatCashFlow,
  },
];

// ---------------------------------------------------------------------------
// Text with styles. A line is a list of [text, style] segments; the same lines
// are printed with ANSI colours and drawn into the frames.

const ANSI = {
  dim: "\x1b[2m", bold: "\x1b[1m", cyan: "\x1b[36m", green: "\x1b[32m", red: "\x1b[31m",
  yellow: "\x1b[33m", banner: "\x1b[30;43;1m", head: "\x1b[1;4m", low: "\x1b[1;33m",
};
const color = process.stdout.isTTY && !process.env.NO_COLOR;
const toAnsi = (line) => line.map(([text, style]) => (style && color ? `${ANSI[style]}${text}\x1b[0m` : text)).join("");

const money = (n) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const signed = (n, symbol = "") => `${n >= 0 ? "+" : "-"}${symbol}${money(Math.abs(n))}`;
const pad = (s, w) => String(s).padEnd(w);
const lpad = (s, w) => String(s).padStart(w);
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const monthName = (iso) => MONTHS[Number(iso.slice(5, 7)) - 1];
const shortDate = (iso) => `${monthName(iso)} ${Number(iso.slice(8, 10))}`;
const bar = (value, max, width) => "█".repeat(Math.max(0, Math.round((value / max) * width)));

function formatSpending(r) {
  const partial = (m) => !r.last_full_month || m > r.last_full_month;
  const labels = r.months.map((m) => `${monthName(m)}${partial(m) ? "*" : " "}`);
  const lines = [[
    [`  ${pad("Category", 14)}`, "head"],
    ...labels.map((l) => [lpad(l, 10), "head"]),
    [lpad("avg/mo", 10), "head"],
    [lpad(`${monthName(r.last_full_month)} vs before`, 16), "head"],
  ]];
  for (const c of r.categories) {
    const change = c.change_pct;
    const rounded = change === null ? null : Math.round(change);
    const changeText = rounded === null ? "—" : `${rounded > 0 ? "+" : ""}${rounded}%`;
    const style = change !== null && change >= 25 ? "red" : change !== null && change <= -25 ? "green" : "";
    const arrow = change !== null && change >= 25 ? " ▲" : change !== null && change <= -25 ? " ▼" : "  ";
    lines.push([
      [`  ${pad(c.name, 14)}`, ""],
      ...c.monthly_totals.map((v) => [lpad(money(v), 10), ""]),
      [lpad(c.average_monthly === null ? "—" : money(c.average_monthly), 10), ""],
      [lpad(changeText, 14), style],
      [arrow, style],
    ]);
  }
  lines.push([]);
  lines.push([[`  $${money(r.total_spent)} spent since ${shortDate(r.since_date)} over ${r.transaction_count} transactions, top ${r.categories.length} of ${r.category_count} categories.`, "dim"]]);
  lines.push([["  * month still running: left out of the average and the change.", "dim"]]);
  return lines;
}

function formatRecurring(r) {
  const lines = [[
    [`  ${pad("Payee", 25)}`, "head"], [pad("every", 9), "head"], [lpad("latest", 9), "head"],
    [lpad("per year", 11), "head"], [lpad("next", 9), "head"], ["   note", "head"],
  ]];
  for (const x of r.recurring) {
    const note = x.possibly_lapsed
      ? ["may have stopped", "green"]
      : !x.already_scheduled
        ? ["not scheduled in YNAB", "yellow"]
        : ["", ""];
    lines.push([
      [`  ${pad(x.payee_name, 25)}`, ""], [pad(x.cadence, 9), ""], [lpad(money(x.latest_amount), 9), ""],
      [lpad(money(x.annual_cost), 11), ""], [lpad(shortDate(x.next_expected_date), 9), ""], [`   ${note[0]}`, note[1]],
    ]);
  }
  lines.push([]);
  lines.push([[`  ${r.count} found in the last year · $${money(r.annual_cost_active)} a year still active · a heuristic: check before acting.`, "dim"]]);
  return lines;
}

function formatForecast(r) {
  const byDay = new Map(r.running_balance.map((d) => [d.date, d.balance]));
  const max = Math.max(r.starting_balance, ...r.running_balance.map((d) => d.balance));
  const lines = [
    [["  Accounts: ", "dim"], [r.accounts.join(", "), ""], ["   start ", "dim"], [`$${money(r.starting_balance)}`, "bold"],
      ["  →  end ", "dim"], [`$${money(r.ending_balance)}`, "bold"], [`  (${shortDate(r.until_date)})`, "dim"]],
    [["  Low point: ", "dim"], [`$${money(r.low_point.balance)} on ${shortDate(r.low_point.date)}`, "low"]],
    [],
    [[`  ${pad("Date", 8)}`, "head"], [pad("Scheduled", 25), "head"], [lpad("amount", 10), "head"], [lpad("balance that day", 18), "head"]],
  ];
  let shown = null;
  for (const e of r.events) {
    const sameDay = shown === e.date;
    const dayEnd = byDay.get(e.date);
    const isLast = r.events.filter((x) => x.date === e.date).at(-1) === e;
    const low = e.date === r.low_point.date;
    lines.push([
      [`  ${pad(sameDay ? "" : shortDate(e.date), 8)}`, low ? "low" : ""],
      [pad(e.payee_name, 25), low ? "low" : ""],
      [lpad(signed(e.amount), 10), e.amount >= 0 ? "green" : ""],
      [lpad(isLast ? money(dayEnd) : "", 12), low ? "low" : ""],
      [isLast ? `  ${bar(dayEnd, max, 14)}` : "", low ? "low" : "dim"],
    ]);
    shown = e.date;
  }
  lines.push([]);
  lines.push([[`  ${r.note}`, "dim"]]);
  return lines;
}

function formatCashFlow(r) {
  const max = Math.max(...r.months.map((m) => Math.abs(m.net)));
  const lines = [[[`  ${pad("Month", 10)}`, "head"], [lpad("income", 11), "head"], [lpad("spent", 11), "head"], [lpad("net", 12), "head"]]];
  for (const m of r.months) {
    const running = m.partial === true;
    lines.push([
      [`  ${pad(`${monthName(m.month)} ${m.month.slice(0, 4)}${running ? "*" : ""}`, 10)}`, ""],
      [lpad(money(m.income), 11), ""],
      [lpad(money(m.spent), 11), ""],
      [lpad(signed(m.net), 12), m.net >= 0 ? "green" : "red"],
      [`  ${bar(Math.abs(m.net), max, 20)}`, m.net >= 0 ? "green" : "red"],
    ]);
  }
  lines.push([]);
  // The server averages full months only, leaving out the running month.
  const fullOnly = r.average_months < r.month_count;
  const over = fullOnly ? ` over the ${r.average_months} full month${r.average_months === 1 ? "" : "s"}` : "";
  lines.push([[`  ${r.month_count} months: income $${money(r.total_income)} · spent $${money(r.total_spent)} · net ${signed(r.net, "$")}`, "dim"]]);
  lines.push([[`  Average ${signed(r.average_monthly_net, "$")} a month${over}.`, "dim"]]);
  lines.push([[`  Uses YNAB's own monthly totals. * month still running${fullOnly ? ", left out of the average" : ""}.`, "dim"]]);
  return lines;
}

// ---------------------------------------------------------------------------
// Running the server.

async function runScenes() {
  if (!existsSync(serverEntry)) {
    throw new Error("dist/index.js is missing: run `npm run build` first.");
  }
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: ["--import", new URL("./mock-ynab.mjs", import.meta.url).href, serverEntry],
    // Only what the server needs: no real token, and nothing from the caller's environment.
    env: { PATH: process.env.PATH ?? "", YNAB_API_TOKEN: "sample-token-not-real", YNAB_PLAN_ID: SAMPLE_PLAN_ID },
    stderr: "pipe",
  });
  const client = new Client({ name: "ynab-mcp-server-demo", version: "1.0.0" });
  await client.connect(transport);

  try {
    const server = client.getServerVersion();
    const { tools } = await client.listTools();
    const results = [];
    for (const scene of SCENES) {
      const reply = await client.callTool({ name: scene.tool, arguments: scene.arguments });
      const text = reply.content?.[0]?.text ?? "";
      if (reply.isError) throw new Error(`${scene.tool} failed: ${text}`);
      results.push({ ...scene, reply: JSON.parse(text) });
    }
    return { server, toolCount: tools.length, results };
  } finally {
    await client.close();
  }
}

function buildScreens({ server, toolCount, results }) {
  const header = [
    [[BANNER, "banner"], [BANNER_TEXT, "yellow"]],
    [],
    [["$ ", "dim"], ["node scripts/demo/record.mjs", "bold"]],
    [["connected to ", "dim"], [`${server.name} ${server.version}`, "cyan"], [` over stdio · ${toolCount} tools (read-only mode)`, "dim"]],
    [],
  ];
  return results.map((s) => {
    const ask = [
      [[`# ${s.question}`, "cyan"]],
      [["→ tools/call ", "dim"], [s.tool, "bold"], [` ${JSON.stringify(s.arguments)}`, "dim"]],
      [],
    ];
    const answer = [
      ...s.format(s.reply),
      [],
      [["  ↳ formatted from the tool's JSON reply; full replies in docs/demo/transcript.json", "dim"]],
    ];
    return { key: s.key, header, ask, answer };
  });
}

// ---------------------------------------------------------------------------
// Rendering.

const COLORS = {
  dim: "color:#8b949e", bold: "color:#f0f6fc;font-weight:700", cyan: "color:#79c0ff", green: "color:#7ee787",
  red: "color:#ff7b72", yellow: "color:#e3b341", banner: "background:#e3b341;color:#0d1117;font-weight:700",
  head: "color:#f0f6fc;font-weight:700;text-decoration:underline;text-decoration-color:#30363d;text-underline-offset:4px",
  low: "color:#e3b341;font-weight:700",
};
const escape = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
// Block characters leave gaps between glyphs in most fonts, so bars are drawn as solid boxes.
const segmentHtml = (text, style) => {
  const css = style ? COLORS[style] : "";
  const bar = text.match(/^(\s*)(█+)$/);
  if (bar) return `${bar[1]}<span class="meter" style="${css};width:${bar[2].length}ch"></span>`;
  return css ? `<span style="${css}">${escape(text)}</span>` : escape(text);
};
const lineHtml = (line) => `<div class="l">${line.map(([t, s]) => segmentHtml(t, s)).join("") || "&nbsp;"}</div>`;

function page(rows) {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
  html,body{margin:0;background:#010409}
  .win{margin:16px;border:1px solid #30363d;border-radius:10px;overflow:hidden;background:#0d1117;box-shadow:0 8px 24px rgba(0,0,0,.5)}
  .bar{height:30px;background:#161b22;border-bottom:1px solid #30363d;display:flex;align-items:center;padding:0 12px;gap:7px;font:12px/1 system-ui,sans-serif;color:#8b949e}
  .dot{width:11px;height:11px;border-radius:50%;background:#30363d}
  .title{flex:1;text-align:center;margin-right:40px}
  .term{padding:14px 18px;font:14px/1.5 "JetBrains Mono","DejaVu Sans Mono",monospace;color:#c9d1d9;white-space:pre;height:${rows * 21}px}
  .l{height:21px}
  .meter{display:inline-block;height:13px;vertical-align:-1px;background:currentColor;border-radius:2px}
  </style></head><body><div class="win"><div class="bar"><span class="dot"></span><span class="dot"></span><span class="dot"></span>
  <span class="title">ynab-mcp-server · demo on sample data</span></div><div class="term" id="t"></div></div></body></html>`;
}

async function renderFrames(screens) {
  // Playwright is not a dependency of the server: use one that is installed
  // globally or with `npm install --no-save playwright`.
  const { chromium } = createRequire(import.meta.url)("playwright");
  const rows = Math.max(...screens.map((s) => s.header.length + s.ask.length + s.answer.length));
  const width = 1000;
  const height = rows * 21 + 28 + 30 + 32 + 2;
  const frames = [];
  const first = screens[0];
  frames.push({ lines: first.header, seconds: 1.4 });
  for (const s of screens) {
    frames.push({ lines: [...s.header, ...s.ask], seconds: 1.1 });
    frames.push({ lines: [...s.header, ...s.ask, ...s.answer], seconds: 5.6, still: s.key });
  }

  const browser = await chromium.launch();
  try {
    const work = mkdtempSync(join(tmpdir(), "ynab-demo-"));
    const shoot = async (scale, list) => {
      const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale });
      const tab = await context.newPage();
      await tab.setContent(page(rows));
      await tab.evaluate(() => document.fonts.ready);
      const files = [];
      for (const [i, frame] of list.entries()) {
        await tab.evaluate((html) => { document.getElementById("t").innerHTML = html; }, frame.lines.map(lineHtml).join(""));
        const file = join(work, `${scale}x-${String(i).padStart(2, "0")}.png`);
        await tab.screenshot({ path: file });
        files.push(file);
      }
      await context.close();
      return files;
    };

    // Stills, sharp at 2x, one per question.
    const stills = frames.filter((f) => f.still);
    const stillFiles = await shoot(2, stills);
    stills.forEach((f, i) => copyFileSync(stillFiles[i], join(outDir, `${i + 1}-${f.still}.png`)));

    // The animation, at 1.5x: sharp enough on high-density screens, still small.
    const frameFiles = await shoot(1.5, frames);
    const list = frames.map((f, i) => `file '${frameFiles[i]}'\nduration ${f.seconds}`).join("\n") + `\nfile '${frameFiles.at(-1)}'\n`;
    const listFile = join(work, "frames.txt");
    writeFileSync(listFile, list);
    const ffmpeg = (...a) => execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...a], { stdio: "inherit" });
    const palette = join(work, "palette.png");
    ffmpeg("-f", "concat", "-safe", "0", "-i", listFile, "-vf", "palettegen=max_colors=96:stats_mode=full", palette);
    ffmpeg("-f", "concat", "-safe", "0", "-i", listFile, "-i", palette, "-lavfi", "paletteuse=dither=none", "-fps_mode", "vfr", "-loop", "0", join(outDir, "demo.gif"));
    if (mp4) {
      ffmpeg("-f", "concat", "-safe", "0", "-i", listFile, "-vf", "fps=25,format=yuv420p,scale=trunc(iw/2)*2:trunc(ih/2)*2", "-c:v", "libx264", "-preset", "slow", "-crf", "20", "-movflags", "+faststart", join(outDir, "demo.mp4"));
    }
    rmSync(work, { recursive: true, force: true });
    const total = frames.reduce((sum, f) => sum + f.seconds, 0);
    return { seconds: Math.round(total * 10) / 10, stills: stills.length };
  } finally {
    await browser.close();
  }
}

// ---------------------------------------------------------------------------

const run = await runScenes();
const screens = buildScreens(run);
for (const line of screens[0].header) console.log(toAnsi(line));
for (const s of screens) {
  for (const line of [...s.ask, ...s.answer]) console.log(toAnsi(line));
  console.log();
}

mkdirSync(outDir, { recursive: true });
const transcript = {
  note: "Sample data: a made-up plan served by scripts/demo/mock-ynab.mjs. Not a real budget. Regenerate with scripts/demo/record.mjs; dates move with the day it runs.",
  generated_on: new Date().toISOString().slice(0, 10),
  server: run.server,
  tool_count: run.toolCount,
  calls: run.results.map((s) => ({ question: s.question, tool: s.tool, arguments: s.arguments, reply: s.reply })),
};
writeFileSync(join(outDir, "transcript.json"), `${JSON.stringify(transcript, null, 2)}\n`);

if (render) {
  const { seconds, stills } = await renderFrames(screens);
  console.error(`Wrote ${relative(process.cwd(), outDir) || "."}/demo.gif (${seconds}s), ${stills} stills and transcript.json.`);
} else {
  console.error(`Wrote ${relative(process.cwd(), outDir) || "."}/transcript.json.`);
}
