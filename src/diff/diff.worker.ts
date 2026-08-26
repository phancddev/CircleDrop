/**
 * Web Worker entry point for diff calculation when list sizes exceed
 * the inline threshold (>= 2000 total entries).
 *
 * Message protocol:
 *   { kind: "diff", jobId, baselineFollowers, baselineFollowing,
 *     currentFollowers, currentFollowing, baselineId, baselineCreatedAt,
 *     currentId, currentCreatedAt }
 *   → { kind: "diff:done", jobId, diff }
 *   { kind: "diff:error", jobId, message } on failure.
 */

import { buildDiff } from "./compareSnapshots";

interface DiffRequest {
  kind: "diff";
  jobId: string;
  baselineFollowers: string[];
  baselineFollowing: string[];
  currentFollowers: string[];
  currentFollowing: string[];
  baselineId: string;
  baselineCreatedAt: number;
  currentId: string;
  currentCreatedAt: number;
}

interface DiffResponse {
  kind: "diff:done";
  jobId: string;
  diff: ReturnType<typeof buildDiff>;
}

interface DiffError {
  kind: "diff:error";
  jobId: string;
  message: string;
}

self.addEventListener("message", (event: MessageEvent<DiffRequest>) => {
  const msg = event.data;
  if (!msg || msg.kind !== "diff") return;
  try {
    const diff = buildDiff({
      baselineId: msg.baselineId,
      baselineCreatedAt: msg.baselineCreatedAt,
      currentId: msg.currentId,
      currentCreatedAt: msg.currentCreatedAt,
      baselineFollowers: msg.baselineFollowers,
      baselineFollowing: msg.baselineFollowing,
      currentFollowers: msg.currentFollowers,
      currentFollowing: msg.currentFollowing,
    });
    const response: DiffResponse = { kind: "diff:done", jobId: msg.jobId, diff };
    (self as unknown as Worker).postMessage(response);
  } catch (err) {
    const error: DiffError = {
      kind: "diff:error",
      jobId: msg.jobId,
      message: err instanceof Error ? err.message : String(err),
    };
    (self as unknown as Worker).postMessage(error);
  }
});

export type { DiffRequest, DiffResponse, DiffError };
