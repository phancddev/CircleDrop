/**
 * Typed error classes for the scanner layer.
 * Per IMPLEMENTATION_PLAN §9, errors must be actionable (Retry/Cancel)
 * rather than silent.
 */

export type ScannerErrorCode =
  | "not-logged-in"
  | "wrong-profile"
  | "transport-unsupported"
  | "graphql-hash-stale"
  | "graphql-schema-drift"
  | "graphql-auth"
  | "graphql-rate-limit"
  | "graphql-network"
  | "web-api-auth"
  | "web-api-rate-limit"
  | "web-api-network"
  | "web-api-schema-drift"
  | "dom-dialog-not-found"
  | "dom-selector-stale"
  | "dom-challenge-detected"
  | "dom-rate-limit"
  | "dom-timeout"
  | "account-mismatch"
  | "tab-reloaded"
  | "aborted"
  | "incomplete-scan"
  | "unknown";

export class ScannerError extends Error {
  readonly code: ScannerErrorCode;
  readonly retryable: boolean;
  override readonly cause?: unknown;

  constructor(code: ScannerErrorCode, message: string, options?: { retryable?: boolean; cause?: unknown }) {
    super(message);
    this.name = "ScannerError";
    this.code = code;
    this.retryable = options?.retryable ?? false;
    if (options?.cause) this.cause = options.cause;
  }
}

export function isFallbackEligible(err: unknown): boolean {
  if (!(err instanceof ScannerError)) return false;
  switch (err.code) {
    case "transport-unsupported":
    case "graphql-hash-stale":
    case "graphql-schema-drift":
    case "graphql-auth":
    case "graphql-rate-limit":
    case "graphql-network":
    case "web-api-auth":
    case "web-api-rate-limit":
    case "web-api-network":
    case "web-api-schema-drift":
    case "dom-dialog-not-found":
    case "dom-selector-stale":
    case "dom-challenge-detected":
    case "dom-rate-limit":
    case "incomplete-scan":
      return true;
    case "not-logged-in":
    case "wrong-profile":
    case "aborted":
    case "tab-reloaded":
    case "account-mismatch":
      return false;
    default:
      return false;
  }
}

export function isRateLimitError(err: unknown): boolean {
  return err instanceof ScannerError && (
    err.code === "graphql-rate-limit" ||
    err.code === "web-api-rate-limit" ||
    err.code === "dom-rate-limit"
  );
}

export function describeError(err: unknown): { title: string; detail: string; retryable: boolean } {
  if (err instanceof ScannerError) {
    return { title: humanizeCode(err.code), detail: err.message, retryable: err.retryable };
  }
  const message = err instanceof Error ? err.message : String(err);
  return { title: "Scan failed", detail: message, retryable: false };
}

function humanizeCode(code: ScannerErrorCode): string {
  switch (code) {
    case "not-logged-in":
      return "Log in to Instagram first";
    case "wrong-profile":
      return "Open your own profile to scan";
    case "transport-unsupported":
      return "Transport not supported";
    case "graphql-hash-stale":
      return "Instagram query hash is stale";
    case "graphql-schema-drift":
      return "Instagram response shape changed";
    case "graphql-auth":
      return "Instagram session rejected";
    case "graphql-rate-limit":
      return "Instagram rate limit";
    case "graphql-network":
      return "Network error";
    case "web-api-auth":
      return "Instagram session rejected";
    case "web-api-rate-limit":
      return "Instagram rate limit";
    case "web-api-network":
      return "Instagram background API failed";
    case "web-api-schema-drift":
      return "Instagram background API changed";
    case "dom-dialog-not-found":
      return "Instagram followers/following dialog not found";
    case "dom-selector-stale":
      return "Instagram UI changed";
    case "dom-challenge-detected":
      return "Instagram challenge detected";
    case "dom-rate-limit":
      return "Instagram rate limit";
    case "dom-timeout":
      return "Scan timed out";
    case "account-mismatch":
      return "Account changed mid-scan";
    case "tab-reloaded":
      return "Tab was reloaded";
    case "aborted":
      return "Scan cancelled";
    case "incomplete-scan":
      return "Scan incomplete";
    default:
      return "Unexpected error";
  }
}
