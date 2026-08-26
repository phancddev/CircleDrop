import type { ScanDiff } from "@domain/types";
import type { DiffRequest, DiffResponse, DiffError } from "./diff.worker";
import { buildDiff } from "./compareSnapshots";

/** Threshold (combined members) above which diff is offloaded to a worker. */
export const WORKER_THRESHOLD = 2000;

/**
 * Schedule a diff. Uses a Worker when the combined list size exceeds
 * WORKER_THRESHOLD, falls back to inline calculation otherwise (and in
 * environments without Worker support).
 */
export async function computeDiff(input: {
  baselineId: string;
  baselineCreatedAt: number;
  currentId: string;
  currentCreatedAt: number;
  baselineFollowers: string[];
  baselineFollowing: string[];
  currentFollowers: string[];
  currentFollowing: string[];
}): Promise<ScanDiff> {
  const combinedSize =
    input.baselineFollowers.length +
    input.baselineFollowing.length +
    input.currentFollowers.length +
    input.currentFollowing.length;

  if (combinedSize < WORKER_THRESHOLD || typeof Worker === "undefined") {
    return buildDiff(input);
  }

  return runDiffInWorker(input);
}

function runDiffInWorker(input: {
  baselineId: string;
  baselineCreatedAt: number;
  currentId: string;
  currentCreatedAt: number;
  baselineFollowers: string[];
  baselineFollowing: string[];
  currentFollowers: string[];
  currentFollowing: string[];
}): Promise<ScanDiff> {
  return new Promise((resolve, reject) => {
    let worker: Worker;
    try {
      worker = new Worker(new URL("./diff.worker.ts", import.meta.url), { type: "module" });
    } catch {
      // Fallback to inline if module workers are unavailable.
      resolve(buildDiff(input));
      return;
    }

    const jobId = `job_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    const handleMessage = (event: MessageEvent<DiffResponse | DiffError>) => {
      const msg = event.data;
      if (!msg || msg.jobId !== jobId) return;
      worker.removeEventListener("message", handleMessage);
      worker.removeEventListener("error", handleError);
      worker.terminate();
      if (msg.kind === "diff:done") {
        resolve(msg.diff);
      } else {
        reject(new Error(msg.message));
      }
    };

    const handleError = (event: ErrorEvent) => {
      worker.removeEventListener("message", handleMessage);
      worker.removeEventListener("error", handleError);
      worker.terminate();
      // Fall back to inline so a worker bug never silently drops a result.
      resolve(buildDiff(input));
      // Still surface the error for debugging.
      // eslint-disable-next-line no-console
      console.warn("[CircleDrop] diff worker error, fell back to inline:", event.message);
    };

    worker.addEventListener("message", handleMessage);
    worker.addEventListener("error", handleError);

    const request: DiffRequest = { kind: "diff", jobId, ...input };
    worker.postMessage(request);
  });
}
