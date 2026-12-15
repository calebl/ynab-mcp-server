import { describe, it, expect } from "vitest";

import { parseServiceAccountKey } from "../worker/google-calendar.js";

// Made-up key material: the tests check that none of it reaches an error message.
const PRIVATE_KEY = "-----BEGIN PRIVATE KEY-----\nMIIEvQIBADANBgkqhkiG9w0BAQEFAASCBKcwggSjAgEAAoIBAQC7\n-----END PRIVATE KEY-----\n";
const KEY_FILE = JSON.stringify({
  type: "service_account",
  client_email: "reminder@example.iam.gserviceaccount.com",
  private_key: PRIVATE_KEY,
});

function messageOf(json: string): string {
  try {
    parseServiceAccountKey(json);
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error("expected parseServiceAccountKey to throw");
}

describe("parseServiceAccountKey", () => {
  it("returns the email and private key from a key file", () => {
    expect(parseServiceAccountKey(KEY_FILE)).toEqual({
      client_email: "reminder@example.iam.gserviceaccount.com",
      private_key: PRIVATE_KEY,
    });
  });

  it.each([
    ["an unquoted private key", '{"client_email":"a@b","private_key":MIIEvQIBADANBgkqhkiG9w0B}'],
    ["the key file base64-encoded", btoa(KEY_FILE)],
    ["a truncated key file", KEY_FILE.slice(0, 120)],
    ["trailing text", `${KEY_FILE}MIIEvQIBADANBgkq`],
  ])("names the setting without quoting it when it is not JSON (%s)", (_case, json) => {
    // JSON.parse's own message can quote part of the input, as it does for the first two.
    expect(() => JSON.parse(json)).toThrow();

    const message = messageOf(json);
    expect(message).toBe("GOOGLE_SERVICE_ACCOUNT_JSON is not valid JSON");
    expect(message).not.toContain("MIIE");
    expect(message).not.toContain("eyJ");
  });

  it.each([["null"], ["[]"], ['"a string"'], ["42"]])("refuses JSON that is not an object (%s)", (json) => {
    expect(messageOf(json)).toBe("GOOGLE_SERVICE_ACCOUNT_JSON is not a JSON object");
  });

  it("refuses a key file without client_email or private_key", () => {
    expect(messageOf(JSON.stringify({ type: "service_account", client_email: "a@b" }))).toBe(
      "GOOGLE_SERVICE_ACCOUNT_JSON is missing client_email or private_key",
    );
  });
});
