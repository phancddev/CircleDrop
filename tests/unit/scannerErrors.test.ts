import { describe, expect, it } from "vitest";
import { ScannerError, describeError, isFallbackEligible, isRateLimitError } from "@/scanner/scannerErrors";

describe("scannerErrors", () => {
  it("classifies fallback-eligible errors", () => {
    const cases: Array<[string, boolean]> = [
      ["graphql-hash-stale", true],
      ["graphql-schema-drift", true],
      ["graphql-auth", true],
      ["graphql-rate-limit", true],
      ["graphql-network", true],
      ["dom-dialog-not-found", true],
      ["dom-selector-stale", true],
      ["dom-challenge-detected", true],
      ["dom-rate-limit", true],
      ["incomplete-scan", true],
      ["not-logged-in", false],
      ["wrong-profile", false],
      ["aborted", false],
      ["account-mismatch", false],
      ["tab-reloaded", false],
    ];
    for (const [code, expected] of cases) {
      const err = new ScannerError(code as never, "x");
      expect(isFallbackEligible(err)).toBe(expected);
    }
  });

  it("flags rate-limit errors", () => {
    expect(isRateLimitError(new ScannerError("graphql-rate-limit", "x"))).toBe(true);
    expect(isRateLimitError(new ScannerError("dom-rate-limit", "x"))).toBe(true);
    expect(isRateLimitError(new ScannerError("aborted", "x"))).toBe(false);
  });

  it("describes errors with human-readable titles", () => {
    expect(describeError(new ScannerError("not-logged-in", "msg"))).toMatchObject({
      title: "Log in to Instagram first",
      retryable: false,
    });
    const fallback = describeError(new Error("oops"));
    expect(fallback.title).toBe("Scan failed");
  });
});
