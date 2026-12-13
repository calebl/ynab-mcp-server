import * as ynab from "ynab";

import { buildSamplePlan, sampleToday, SAMPLE_PLAN_ID, SAMPLE_PLAN_NAME, type SamplePlan, type SampleTransaction } from "./samplePlan.js";

/**
 * Sample mode: the server answers from a made-up plan (samplePlan.ts) instead
 * of YNAB, so anyone can try it without a YNAB account or token.
 *
 * The YNAB client is given its own fetch, which answers the API's GET routes
 * from the sample plan in the API's JSON shape and refuses everything else.
 * Its base URL is a reserved, unresolvable host, so no request can reach
 * api.ynab.com even if something bypassed that fetch.
 */

/** Stands in for a token in sample mode; it is never sent anywhere. */
export const SAMPLE_TOKEN = "sample-mode-no-token";

/** Where the sample client "sends" requests. `.invalid` never resolves (RFC 2606). */
export const SAMPLE_API_BASE = "https://ynab-sample.invalid/v1";

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

function apiError(status: number, id: string, name: string, detail: string): Response {
  return json(status, { error: { id, name, detail } });
}

/** A route's handler: the decoded path parameters (whole match first), the request URL and the plan. */
type Handler = (params: string[], url: URL, plan: SamplePlan) => unknown;

/** A path segment, decoded; a malformed escape is kept as it came, and simply matches nothing. */
function decodeSegment(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

/** The month a path names: "current", or any date in it (YYYY-MM-DD). */
const monthKey = (plan: SamplePlan, month: string) => {
  if (month === "current") return plan.months[plan.months.length - 1];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(month)) return undefined;
  return plan.months.find((m) => m.month.slice(0, 7) === month.slice(0, 7));
};

/** The API's transaction filters: since_date, until_date and type (uncategorized or unapproved). */
function filterTransactions(rows: SampleTransaction[], url: URL, hybrid = false) {
  const since = url.searchParams.get("since_date") ?? "";
  const until = url.searchParams.get("until_date") ?? "9999-12-31";
  const type = url.searchParams.get("type");
  const transactions = rows
    .filter((t) => t.date >= since && t.date <= until)
    .filter((t) => type !== "uncategorized" || (!t.category_id && !t.transfer_account_id))
    .filter((t) => type !== "unapproved" || !t.approved)
    .map((t) => (hybrid ? { ...t, type: "transaction", parent_transaction_id: null } : t));
  return { transactions, server_knowledge: 1 };
}

// The id GetTransactionsTool looks for to name the missing transaction.
const notFound = () => apiError(404, "404", "not_found", "Resource not found");

function found<T>(value: T | undefined, wrap: (value: T) => unknown) {
  return value === undefined ? notFound() : wrap(value);
}

/** GET routes after /v1/plans/{plan_id}. */
const planRoutes: Array<[RegExp, Handler]> = [
  [/^$/, (_m, _u, p) => ({ plan: p.plan, server_knowledge: 1 })],
  [/^\/settings$/, (_m, _u, p) => ({ settings: p.settings })],
  [/^\/accounts$/, (_m, _u, p) => ({ accounts: p.accounts, server_knowledge: 1 })],
  [/^\/accounts\/([^/]+)$/, ([, id], _u, p) => found(p.accounts.find((a) => a.id === id), (account) => ({ account }))],
  [/^\/accounts\/([^/]+)\/transactions$/, ([, id], u, p) =>
    filterTransactions(p.transactions.filter((t) => t.account_id === id), u)],
  [/^\/categories$/, (_m, _u, p) => ({ category_groups: p.categoryGroups, server_knowledge: 1 })],
  [/^\/categories\/([^/]+)$/, ([, id], _u, p) =>
    found(p.months[p.months.length - 1].categories.find((c) => c.id === id), (category) => ({ category }))],
  [/^\/categories\/([^/]+)\/transactions$/, ([, id], u, p) =>
    filterTransactions(p.transactions.filter((t) => (id === "cat-uncategorized" ? !t.category_id && !t.transfer_account_id : t.category_id === id)), u, true)],
  [/^\/months$/, (_m, _u, p) => ({ months: p.months.map(({ categories: _categories, ...summary }) => summary), server_knowledge: 1 })],
  [/^\/months\/([^/]+)$/, ([, month], _u, p) => found(monthKey(p, month), (detail) => ({ month: detail }))],
  [/^\/months\/([^/]+)\/categories\/([^/]+)$/, ([, month, id], _u, p) =>
    found(monthKey(p, month)?.categories.find((c) => c.id === id), (category) => ({ category }))],
  [/^\/months\/([^/]+)\/transactions$/, ([, month], u, p) => {
    const detail = monthKey(p, month);
    if (!detail) return notFound();
    return filterTransactions(p.transactions.filter((t) => t.date.startsWith(detail.month.slice(0, 7))), u);
  }],
  [/^\/payees$/, (_m, _u, p) => ({ payees: p.payees, server_knowledge: 1 })],
  [/^\/payees\/([^/]+)$/, ([, id], _u, p) => found(p.payees.find((payee) => payee.id === id), (payee) => ({ payee }))],
  [/^\/payees\/([^/]+)\/transactions$/, ([, id], u, p) =>
    filterTransactions(p.transactions.filter((t) => t.payee_id === id), u, true)],
  [/^\/transactions$/, (_m, u, p) => filterTransactions(p.transactions, u)],
  [/^\/transactions\/([^/]+)$/, ([, id], _u, p) =>
    found(p.transactions.find((t) => t.id === id), (transaction) => ({ transaction, server_knowledge: 1 }))],
  [/^\/scheduled_transactions$/, (_m, _u, p) => ({ scheduled_transactions: p.scheduled, server_knowledge: 1 })],
  [/^\/scheduled_transactions\/([^/]+)$/, ([, id], _u, p) =>
    found(p.scheduled.find((s) => s.id === id), (scheduled_transaction) => ({ scheduled_transaction }))],
];

/** Plan ids the sample answers to: its own, and YNAB's aliases for the default plan. */
const PLAN_ALIASES = new Set([SAMPLE_PLAN_ID, "last-used", "default"]);

/**
 * A fetch that serves the YNAB API from the sample plan. The plan is rebuilt
 * when the UTC day changes, so a long-running server keeps recent dates.
 */
export function createSampleFetch(now: () => Date = () => new Date()) {
  let builtFor = "";
  let plan: SamplePlan | undefined;
  const current = () => {
    const today = sampleToday(now());
    const key = today.toISOString().slice(0, 10);
    if (!plan || key !== builtFor) {
      plan = buildSamplePlan(today);
      builtFor = key;
    }
    return plan;
  };

  return async function sampleFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
    const href = input instanceof Request ? input.url : String(input);
    const method = (init.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
    if (!href.startsWith(`${SAMPLE_API_BASE}/`)) {
      throw new Error(`Sample mode serves only the sample plan; refused a request to ${href}`);
    }
    if (method !== "GET") {
      return apiError(403, "403.sample", "sample_data_read_only", "This is a made-up sample plan: it is read-only.");
    }

    const url = new URL(href);
    const path = url.pathname.slice(new URL(SAMPLE_API_BASE).pathname.length);
    const sample = current();
    if (path === "/plans") return json(200, { data: { plans: [sample.plan], default_plan: sample.plan } });
    if (path === "/user") return json(200, { data: { user: { id: "sample-user" } } });

    const planPath = path.match(/^\/plans\/([^/]+)(.*)$/);
    if (!planPath) return notFound();
    if (!PLAN_ALIASES.has(decodeSegment(planPath[1]))) {
      return apiError(404, "404.2", "resource_not_found", `Plan not found. Sample mode has one plan, "${SAMPLE_PLAN_NAME}" (${SAMPLE_PLAN_ID}).`);
    }
    for (const [pattern, handler] of planRoutes) {
      const match = planPath[2].match(pattern);
      if (!match) continue;
      const body = handler(match.map((part, i) => (i === 0 ? part : decodeSegment(part))), url, sample);
      return body instanceof Response ? body : json(200, { data: body });
    }
    return notFound();
  };
}

/**
 * A YNAB client that answers from the sample plan and never reaches YNAB.
 *
 * `ynab.API`'s constructor takes no fetch, so this replaces the configuration
 * it built. That works because the SDK creates each endpoint group (plans,
 * accounts, ...) lazily, on first use, from `_configuration`. If an upgrade
 * built them in the constructor instead, the groups would keep the unresolvable
 * base URL and global fetch, and the sample-mode tests that forbid network
 * access would fail.
 */
export class SampleYnabApi extends ynab.API {
  constructor(fetchApi: ynab.FetchAPI = createSampleFetch()) {
    super(SAMPLE_TOKEN, SAMPLE_API_BASE);
    this._configuration = new ynab.Configuration({
      accessToken: SAMPLE_TOKEN,
      basePath: SAMPLE_API_BASE,
      fetchApi,
    });
  }
}
