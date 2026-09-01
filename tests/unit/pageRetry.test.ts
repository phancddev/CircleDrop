import { describe, expect, it } from "vitest";
import { ScannerError } from "@/scanner/scannerErrors";
import {
  PAGE_FETCH_ATTEMPTS,
  emptyPageWithCursorError,
  isTransientPageError,
  retryDelayMs,
  withPageRetries,
} from "@/scanner/pageRetry";

describe("isTransientPageError", () => {
  it("retries network, rate-limit, and empty-page errors", () => {
    expect(isTransientPageError(new ScannerError("web-api-network", "x", { retryable: true }))).toBe(
      true,
    );
    expect(isTransientPageError(new ScannerError("web-api-rate-limit", "x", { retryable: false }))).toBe(
      true,
    );
    expect(isTransientPageError(emptyPageWithCursorError())).toBe(true);
    expect(isTransientPageError(new TypeError("Failed to fetch"))).toBe(true);
  });

  it("does not retry auth, abort, or schema drift", () => {
    expect(isTransientPageError(new ScannerError("aborted", "x", { retryable: false }))).toBe(false);
    expect(isTransientPageError(new ScannerError("web-api-auth", "x", { retryable: false }))).toBe(
      false,
    );
    expect(
      isTransientPageError(new ScannerError("graphql-schema-drift", "x", { retryable: false })),
    ).toBe(false);
    expect(isTransientPageError(new ScannerError("not-logged-in", "x"))).toBe(false);
  });
});

describe("withPageRetries", () => {
  it("retries the same operation and returns the first success", async () => {
    let calls = 0;
    const result = await withPageRetries({
      signal: new AbortController().signal,
      wait: async () => undefined,
      run: async () => {
        calls += 1;
        if (calls < 3) {
          throw new ScannerError("web-api-network", "flaky", { retryable: true });
        }
        return "ok";
      },
    });
    expect(result).toBe("ok");
    expect(calls).toBe(3);
  });

  it("does not retry non-transient errors", async () => {
    let calls = 0;
    await expect(
      withPageRetries({
        signal: new AbortController().signal,
        wait: async () => undefined,
        run: async () => {
          calls += 1;
          throw new ScannerError("web-api-auth", "nope", { retryable: false });
        },
      }),
    ).rejects.toMatchObject({ code: "web-api-auth" });
    expect(calls).toBe(1);
  });

  it("gives up after PAGE_FETCH_ATTEMPTS", async () => {
    let calls = 0;
    await expect(
      withPageRetries({
        signal: new AbortController().signal,
        wait: async () => undefined,
        run: async () => {
          calls += 1;
          throw new ScannerError("web-api-network", "still down", { retryable: true });
        },
      }),
    ).rejects.toMatchObject({ code: "web-api-network" });
    expect(calls).toBe(PAGE_FETCH_ATTEMPTS);
  });

  it("uses a longer backoff for rate limits", () => {
    const network = retryDelayMs(1, new ScannerError("web-api-network", "x", { retryable: true }));
    const limited = retryDelayMs(
      1,
      new ScannerError("web-api-rate-limit", "x", { retryable: true }),
    );
    expect(limited).toBeGreaterThan(network);
  });
});
