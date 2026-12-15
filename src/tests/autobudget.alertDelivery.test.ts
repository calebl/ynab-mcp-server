import { describe, expect, it } from "vitest";

import { runAutobudget, status } from "../worker/autobudget/run.js";
import { Store } from "../worker/autobudget/store.js";
import type { WorkerEnv } from "../worker/env.js";
import { createTestD1 } from "./stubs/d1.js";
import { category, fakeApis, groups, month, PLAN_ID, type RecordedRequest } from "./stubs/ynab-api.js";

/**
 * A failed send and a failed record of a sent alert must both show in the
 * run record, and must not be confused with each other (issue #167).
 */

const NIGHT = new Date("2026-10-18T03:00:00Z");
const DIGEST_TIME = new Date("2026-10-18T08:05:00Z");
const hoursLater = (hours: number) => new Date(NIGHT.getTime() + hours * 3_600_000);
const HIDDEN_PLAN = "22222222-2222-4222-8222-222222222222";

const overspent = category({ id: "c-fun", name: "Fun Money", balance: -20_000 });

function scenario() {
  return fakeApis({
    categoryGroups: groups([overspent]),
    month: month({ categories: [overspent] }),
  });
}

function makeEnv(db: D1Database, overrides: Partial<WorkerEnv> = {}): WorkerEnv {
  return {
    YNAB_API_TOKEN: "test-token",
    GITHUB_CLIENT_ID: "id",
    GITHUB_CLIENT_SECRET: "secret",
    ALLOWED_GITHUB_LOGIN: "someone",
    YNAB_PLAN_ID: PLAN_ID,
    AUTOBUDGET_DB: db,
    AUTOBUDGET_MODE: "shadow",
    AUTOBUDGET_TIMEZONE: "UTC",
    AUTOBUDGET_DIGEST_HOUR: "8",
    PUSHOVER_APP_TOKEN: "app-token",
    PUSHOVER_USER_KEY: "user-key",
    ...overrides,
  };
}

const pushes = (requests: RecordedRequest[]) => requests.filter((r) => r.url.startsWith("https://api.pushover.net/"));
const pushParams = (request: RecordedRequest) => new URLSearchParams(request.body ?? "");

/** Fails the next batch that records sent alerts, and lets every other write through. */
function failingAlertRecord(db: D1Database): { binding: D1Database; failNext: () => void } {
  let fail = false;
  const binding = new Proxy(db, {
    get(target, property) {
      if (property === "batch") {
        return async (statements: Array<D1PreparedStatement & { sql?: string }>) => {
          if (fail && statements.some((statement) => statement.sql?.startsWith("INSERT OR IGNORE INTO alert"))) {
            fail = false;
            throw new Error("injected alert record failure");
          }
          return target.batch(statements);
        };
      }
      const value = Reflect.get(target, property);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  return { binding, failNext: () => { fail = true; } };
}

/** Fails the next write of the day's digest marker, and lets every other write through. */
function failingDigestRecord(db: D1Database): { binding: D1Database; failNext: () => void } {
  let fail = false;
  const binding = new Proxy(db, {
    get(target, property) {
      if (property === "prepare") {
        return (sql: string) => {
          const statement = target.prepare(sql);
          if (!sql.startsWith("INSERT INTO state")) return statement;
          return new Proxy(statement, {
            get(inner, key) {
              if (key !== "bind") return Reflect.get(inner, key);
              return (...params: unknown[]) => {
                const bound = inner.bind(...params);
                if (!(fail && params[1] === "last_digest")) return bound;
                return new Proxy(bound, {
                  get(boundTarget, boundKey) {
                    if (boundKey !== "run") return Reflect.get(boundTarget, boundKey);
                    return async () => {
                      fail = false;
                      throw new Error("injected digest record failure");
                    };
                  },
                });
              };
            },
          });
        };
      }
      const value = Reflect.get(target, property);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  return { binding, failNext: () => { fail = true; } };
}

async function lastNotifier(env: WorkerEnv): Promise<string | undefined> {
  const summary = (await status(env, NIGHT)).lastRun?.summary;
  return summary ? (JSON.parse(summary) as { notifier?: string }).notifier : undefined;
}

describe("alert delivery in the run record", () => {
  it("records a failed plan-not-visible alert, and sends it on the next run", async () => {
    const apis = scenario();
    const env = makeEnv(createTestD1(), { YNAB_PLAN_ID: HIDDEN_PLAN });

    apis.state.pushoverStatus = 500;
    expect(await runAutobudget(env, { fetch: apis.fetch, now: NIGHT })).toMatchObject({ outcome: "plan_not_visible" });
    expect(await lastNotifier(env)).toBe("failed: Pushover returned HTTP 500");

    apis.state.pushoverStatus = 200;
    await runAutobudget(env, { fetch: apis.fetch, now: hoursLater(1) });
    expect(await lastNotifier(env)).toBe("sent");
    expect(pushes(apis.requests)).toHaveLength(2);

    await runAutobudget(env, { fetch: apis.fetch, now: hoursLater(2) });
    expect(pushes(apis.requests)).toHaveLength(2);
    expect(await lastNotifier(env)).toBe("configured");
  });

  it("says when a plan-not-visible alert went out but was not recorded", async () => {
    const apis = scenario();
    const failure = failingAlertRecord(createTestD1());
    const env = makeEnv(failure.binding, { YNAB_PLAN_ID: HIDDEN_PLAN });

    failure.failNext();
    expect(await runAutobudget(env, { fetch: apis.fetch, now: NIGHT })).toMatchObject({ outcome: "plan_not_visible" });
    expect(pushes(apis.requests)).toHaveLength(1);
    expect(await lastNotifier(env)).toBe("sent, not recorded: injected alert record failure");
  });

  it("leaves the notifier as not configured when Pushover is not set up", async () => {
    const apis = scenario();
    const env = makeEnv(createTestD1(), { YNAB_PLAN_ID: HIDDEN_PLAN, PUSHOVER_APP_TOKEN: undefined });

    expect(await runAutobudget(env, { fetch: apis.fetch, now: NIGHT })).toMatchObject({ outcome: "plan_not_visible" });
    expect(pushes(apis.requests)).toEqual([]);
    expect(await lastNotifier(env)).toBe("not_configured");
  });

  it("says when the daily digest went out but was not recorded, and sends it again", async () => {
    const apis = scenario();
    const db = createTestD1();
    const failure = failingDigestRecord(db);
    const env = makeEnv(failure.binding);
    const digests = () => pushes(apis.requests).filter((r) => pushParams(r).get("title")?.startsWith("Budget digest"));

    failure.failNext();
    const first = await runAutobudget(env, { fetch: apis.fetch, now: DIGEST_TIME });
    expect(first).toMatchObject({ outcome: "ok", digest: "sent, not recorded: injected digest record failure" });
    expect(digests()).toHaveLength(1);
    expect(await new Store(db, PLAN_ID).getState("last_digest")).toBeNull();

    const later = new Date(DIGEST_TIME.getTime() + 3_600_000);
    expect(await runAutobudget(env, { fetch: apis.fetch, now: later })).toMatchObject({ digest: "sent" });
    expect(digests()).toHaveLength(2);
    expect(await new Store(db, PLAN_ID).getState("last_digest")).toBe("2026-10-18");
  });

  it("tells a sent but unrecorded immediate alert apart from a failed send", async () => {
    const apis = scenario();
    const failure = failingAlertRecord(createTestD1());
    const env = makeEnv(failure.binding);

    failure.failNext();
    const outcome = await runAutobudget(env, { fetch: apis.fetch, now: NIGHT });
    expect(outcome).toMatchObject({
      outcome: "ok",
      alertsSent: 0,
      notifier: "sent, not recorded: injected alert record failure",
    });
    expect(pushes(apis.requests)).toHaveLength(1);
  });
});
