import { afterEach, describe, it, expect, vi } from "vitest";

import worker from "../worker/index.js";
import type { WorkerEnv } from "../worker/env.js";

// A malformed key file: JSON.parse's own message for it would quote "MIIEvQIBAD".
const MALFORMED = '{"client_email":"reminder@example.iam.gserviceaccount.com","private_key":MIIEvQIBADANBgkqhkiG9w0B}';

// The reminder fails the way it does when it reaches the setting.
vi.mock("../worker/nag.js", async () => {
  const { parseServiceAccountKey } = await import("../worker/google-calendar.js");
  return {
    runNag: async () => {
      parseServiceAccountKey(MALFORMED);
      return { ran: true };
    },
  };
});

const env: WorkerEnv = {
  YNAB_API_TOKEN: "test-token",
  GITHUB_CLIENT_ID: "id",
  GITHUB_CLIENT_SECRET: "secret",
  ALLOWED_GITHUB_LOGIN: "someone",
  GOOGLE_SERVICE_ACCOUNT_JSON: MALFORMED,
  NAG_CALENDAR_ID: "family@group.calendar.google.com",
};

describe("worker.scheduled", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("logs a failed reminder by the setting's name, without its value", async () => {
    const pending: Promise<unknown>[] = [];
    const ctx = {
      waitUntil: (promise: Promise<unknown>) => pending.push(promise),
    } as unknown as ExecutionContext;
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "log").mockImplementation(() => {});

    await worker.scheduled({} as ScheduledController, env, ctx);
    await expect(Promise.all(pending)).resolves.toBeDefined();

    expect(error).toHaveBeenCalledWith("nag failed:", "GOOGLE_SERVICE_ACCOUNT_JSON is not valid JSON");
    const logged = error.mock.calls.flat().join(" ");
    expect(logged).not.toContain("MIIE");
  });
});
