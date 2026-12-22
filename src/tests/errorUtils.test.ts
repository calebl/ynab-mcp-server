import { describe, it, expect } from "vitest";

import { getErrorMessage, toolError } from "../tools/errorUtils.js";

describe("getErrorMessage", () => {
  it("returns an Error's message", () => {
    expect(getErrorMessage(new Error("boom"))).toBe("boom");
  });

  it("returns the detail of a YNAB API error", () => {
    const error = { error: { id: "404.2", name: "resource_not_found", detail: "Resource not found" } };
    expect(getErrorMessage(error)).toBe("Resource not found");
  });

  it("says the YNAB token was rejected on a 401 instead of a bare Unauthorized", () => {
    const error = { error: { id: "401", name: "unauthorized", detail: "Unauthorized" } };
    expect(getErrorMessage(error)).toBe(
      "The YNAB API token was rejected (401 Unauthorized). Check that YNAB_API_TOKEN is a valid, unrevoked personal access token."
    );
  });

  it("returns the name of a YNAB API error that has no detail", () => {
    expect(getErrorMessage({ error: { id: "429", name: "too_many_requests" } })).toBe("too_many_requests");
  });

  it("falls back to the JSON string when the YNAB error has neither detail nor name", () => {
    expect(getErrorMessage({ error: {} })).toBe('{"error":{}}');
  });

  it("returns the JSON string of a plain object", () => {
    expect(getErrorMessage({ status: 500, reason: "server" })).toBe('{"status":500,"reason":"server"}');
  });

  it("returns a fallback message for an empty object", () => {
    expect(getErrorMessage({})).toBe("Unknown error occurred");
  });

  it("returns a fallback message for a value JSON.stringify throws on", () => {
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    expect(getErrorMessage(circular)).toBe("Unknown error occurred");
  });

  it("does not throw when the error field is null", () => {
    expect(getErrorMessage({ error: null })).toBe('{"error":null}');
  });
});

describe("toolError", () => {
  it("returns an error result whose text parses to the failure shape", () => {
    const result = toolError("x");
    expect(result.isError).toBe(true);
    expect(result.content).toHaveLength(1);
    expect(result.content[0].type).toBe("text");
    expect(JSON.parse(result.content[0].text)).toEqual({ success: false, error: "x" });
  });
});
