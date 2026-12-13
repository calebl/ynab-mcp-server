// Preload for the demo: `node --import ./scripts/demo/mock-ynab.mjs dist/index.js`.
//
// It answers the server's requests to the YNAB API from the made-up plan in
// sample-plan.mjs, in the API's own JSON shape, so the unchanged server runs
// end to end without a YNAB account. Nothing leaves the machine: any request
// to another host fails, and the sample plan is read-only.
//
// Only loaded by the demo script. The published server never imports it.

import { buildSamplePlan, SAMPLE_PLAN_ID } from "./sample-plan.mjs";

const API_ROOT = "https://api.ynab.com/v1";
const plan = buildSamplePlan();

function json(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

function notFound(detail) {
  return json(404, { error: { id: "404.2", name: "resource_not_found", detail } });
}

/** GET routes, matched against the path after /v1. */
const routes = [
  [/^\/plans$/, () => ({ plans: [plan.plan], default_plan: null })],
  [/^\/plans\/([^/]+)$/, () => ({ plan: plan.plan, server_knowledge: 1 })],
  [/^\/plans\/([^/]+)\/settings$/, () => ({ settings: plan.settings })],
  [/^\/plans\/([^/]+)\/accounts$/, () => ({ accounts: plan.accounts, server_knowledge: 1 })],
  [/^\/plans\/([^/]+)\/months$/, () => ({ months: plan.months, server_knowledge: 1 })],
  [/^\/plans\/([^/]+)\/scheduled_transactions$/, () => ({ scheduled_transactions: plan.scheduled, server_knowledge: 1 })],
  [/^\/plans\/([^/]+)\/transactions$/, (url) => {
    const since = url.searchParams.get("since_date") ?? "";
    return { transactions: plan.transactions.filter((t) => t.date >= since), server_knowledge: 1 };
  }],
];

globalThis.fetch = async function sampleYnabFetch(input, init = {}) {
  const request = input instanceof Request ? input : null;
  const href = request ? request.url : String(input);
  const method = (init.method ?? request?.method ?? "GET").toUpperCase();

  if (!href.startsWith(`${API_ROOT}/`)) {
    // The demo is offline by design.
    throw new Error(`Demo mock: refused a request to ${new URL(href).host}; only the sample YNAB API is served.`);
  }

  const url = new URL(href);
  const path = url.pathname.slice("/v1".length);
  if (method !== "GET") {
    return json(400, { error: { id: "400", name: "bad_request", detail: "The demo's sample plan is read-only." } });
  }

  for (const [pattern, handler] of routes) {
    const match = path.match(pattern);
    if (!match) continue;
    const planId = match[1];
    if (planId && planId !== SAMPLE_PLAN_ID && planId !== "last-used" && planId !== "default") {
      return notFound("Plan not found");
    }
    return json(200, { data: handler(url) });
  }
  return notFound(`The demo mock does not serve ${path}`);
};
