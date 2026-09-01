import { ScannerError, isRateLimitError } from "./scannerErrors";

/** First attempt plus this many retries of the same cursor. */
export const PAGE_FETCH_ATTEMPTS = 6;

const NON_RETRYABLE_CODES = new Set<ScannerError["code"]>([
  "aborted",
  "not-logged-in",
  "wrong-profile",
  "graphql-auth",
  "web-api-auth",
  "graphql-hash-stale",
  "graphql-schema-drift",
  "web-api-schema-drift",
  "dom-challenge-detected",
  "account-mismatch",
  "tab-reloaded",
]);

export function emptyPageWithCursorError(): ScannerError {
  return new ScannerError(
    "incomplete-scan",
    "Instagram returned an empty page but still has a next cursor. Retrying the same page so users are not skipped.",
    { retryable: true },
  );
}

export function isTransientPageError(err: unknown): boolean {
  if (err instanceof ScannerError) {
    if (err.code === "aborted" || (err.cause instanceof DOMException && err.cause.name === "AbortError")) {
      return false;
    }
    if (NON_RETRYABLE_CODES.has(err.code)) return false;
    if (isRateLimitError(err)) return true;
    return err.retryable;
  }
  if (err instanceof DOMException && err.name === "AbortError") return false;
  return true;
}

export function retryDelayMs(attempt: number, err: unknown): number {
  const base = isRateLimitError(err) ? 2500 : 600;
  const exp = Math.min(16_000, base * 2 ** Math.max(0, attempt - 1));
  const jitter = Math.floor(Math.random() * 200);
  return exp + jitter;
}

export async function waitForRetry(ms: number, signal: AbortSignal): Promise<void> {
  if (ms <= 0) return;
  if (signal.aborted) {
    throw new ScannerError("aborted", "Scan cancelled", { retryable: false });
  }
  await new Promise<void>((resolve, reject) => {
    const timer = globalThis.setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      globalThis.clearTimeout(timer);
      reject(new ScannerError("aborted", "Scan cancelled", { retryable: false }));
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

/** Overridable in tests so page retries do not sleep. */
export const retryClock = {
  wait: waitForRetry,
};

export async function withPageRetries<T>(args: {
  signal: AbortSignal;
  attempts?: number;
  run: () => Promise<T>;
  onRetry?: (info: { attempt: number; remaining: number; delayMs: number; error: unknown }) => void;
  wait?: (ms: number, signal: AbortSignal) => Promise<void>;
}): Promise<T> {
  const attempts = args.attempts ?? PAGE_FETCH_ATTEMPTS;
  const wait = args.wait ?? retryClock.wait;
  let lastError: unknown;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    if (args.signal.aborted) {
      throw new ScannerError("aborted", "Scan cancelled", { retryable: false });
    }
    try {
      return await args.run();
    } catch (err) {
      lastError = err;
      if (!isTransientPageError(err) || attempt >= attempts) throw err;
      const delayMs = retryDelayMs(attempt, err);
      args.onRetry?.({
        attempt,
        remaining: attempts - attempt,
        delayMs,
        error: err,
      });
      await wait(delayMs, args.signal);
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new ScannerError("unknown", String(lastError), { retryable: true, cause: lastError });
}
