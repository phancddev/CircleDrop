import type { ActiveInstagramAccount, RelationScanResult, ScanSessionResult } from "@domain/types";
import { readAllPagesForRelation, type RouterOptions } from "./adapterRouter";
import { toAccountKey } from "./activeAccount";
import { ScannerError } from "./scannerErrors";
import { diagnosticLog } from "@diagnostics/logger";

/**
 * Orchestrator for a full scan session.
 *
 * Per IMPLEMENTATION_PLAN §6:
 *  - Both relations are scanned independently (each picks its own transport).
 *  - A snapshot is only "complete" when BOTH relations finish AND the
 *    end-of-following timestamp is within 5 minutes of end-of-followers.
 *  - Cancellation produces a partial result that the caller MAY keep
 *    (settings.keepPartialSnapshots) but never diffs against.
 */

const FRESHNESS_WINDOW_MS = 5 * 60 * 1000;

export interface ScanProgressEvent {
  phase: "start" | "relation-start" | "relation-progress" | "relation-end" | "fallback" | "retry" | "end";
  relation?: "followers" | "following";
  followersCount?: number;
  followingCount?: number;
  elapsedMs?: number;
  message?: string;
  transport?: "instagram-web-api" | "internal-graphql" | "instagram-dom";
  iteration?: number;
  retryAttempt?: number;
}

export interface InstagramScannerConfig {
  account: ActiveInstagramAccount;
  signal: AbortSignal;
  router: RouterOptions;
  /** "always" keeps partial snapshots (debug only), "drop" discards them. */
  partialPolicy?: "always" | "drop";
  onProgress?: (event: ScanProgressEvent) => void;
}

export class InstagramScanner {
  private readonly config: Required<Omit<InstagramScannerConfig, "onProgress">> & {
    onProgress?: (event: ScanProgressEvent) => void;
  };
  private cancelled = false;

  constructor(config: InstagramScannerConfig) {
    this.config = {
      partialPolicy: "drop",
      ...config,
    };
  }

  cancel(): void {
    this.cancelled = true;
    try {
      this.config.signal.dispatchEvent(new Event("abort"));
    } catch {
      /* signal may not be abortable */
    }
  }

  async run(): Promise<ScanSessionResult> {
    const startedAt = Date.now();
    diagnosticLog("info", "scan.start", {
      preferGraphql: this.config.router.preferGraphql !== false,
    });
    this.config.onProgress?.({ phase: "start", elapsedMs: 0 });

    const followers = await this.scanRelation("followers", startedAt);
    const following = await this.scanRelation("following", startedAt);

    if (this.cancelled || this.config.signal.aborted) {
      throw new ScannerError("aborted", "Scan cancelled", { retryable: false });
    }

    const fresh = Math.abs(followers.endedAt - following.endedAt) <= FRESHNESS_WINDOW_MS;
    const isComplete =
      followers.endedNaturally &&
      following.endedNaturally &&
      fresh;

    const warnings: string[] = [];
    if (!fresh) {
      warnings.push(
        `Relations ended ${Math.round(
          Math.abs(followers.endedAt - following.endedAt) / 1000,
        )}s apart; treat as stale.`,
      );
    }
    if (followers.warning) warnings.push(`followers: ${followers.warning}`);
    if (following.warning) warnings.push(`following: ${following.warning}`);

    this.config.onProgress?.({
      phase: "end",
      elapsedMs: Date.now() - startedAt,
      followersCount: followers.members.length,
      followingCount: following.members.length,
    });
    diagnosticLog(isComplete ? "info" : "warn", "scan.end", {
      complete: isComplete,
      durationMs: Date.now() - startedAt,
      followersCount: followers.members.length,
      followingCount: following.members.length,
      followersTransport: followers.transport,
      followingTransport: following.transport,
      warningCount: warnings.length,
    });

    return {
      accountKey: toAccountKey(this.config.account).key,
      username: this.config.account.username,
      startedAt,
      endedAt: Date.now(),
      followers,
      following,
      warnings,
      isComplete,
    };
  }

  private async scanRelation(relation: "followers" | "following", sessionStart: number): Promise<RelationScanResult> {
    const startedAt = Date.now();
    this.config.onProgress?.({
      phase: "relation-start",
      relation,
      elapsedMs: startedAt - sessionStart,
    });
    const pageResult = await readAllPagesForRelation({
      relation,
      account: this.config.account,
      signal: this.config.signal,
      options: {
        ...this.config.router,
        onProgress: (state) =>
          this.config.onProgress?.({
            phase: state.retryAttempt ? "retry" : "relation-progress",
            relation,
            elapsedMs: Date.now() - sessionStart,
            ...(relation === "followers"
              ? { followersCount: state.count }
              : { followingCount: state.count }),
            transport: state.transport,
            ...(state.iteration !== undefined ? { iteration: state.iteration } : {}),
            ...(state.retryAttempt !== undefined ? { retryAttempt: state.retryAttempt } : {}),
            ...(state.message ? { message: state.message } : {}),
          }),
        onFallback: ({ relation, reason }) =>
          this.config.onProgress?.({
            phase: "fallback",
            relation,
            message: `Switching to Instagram UI scan (${reason}).`,
          }),
      },
    });
    const endedAt = Date.now();
    this.config.onProgress?.({
      phase: "relation-end",
      relation,
      elapsedMs: endedAt - sessionStart,
      ...(relation === "followers"
        ? { followersCount: pageResult.members.length }
        : { followingCount: pageResult.members.length }),
      transport: pageResult.transport,
    });

    return {
      relation,
      members: pageResult.members.map((m) => ({
        username: m.username,
        ...(m.id ? { id: m.id } : {}),
        ...(m.fullName ? { fullName: m.fullName } : {}),
        ...(m.profilePictureUrl ? { profilePictureUrl: m.profilePictureUrl } : {}),
      })),
      transport: pageResult.transport,
      startedAt,
      endedAt,
      endedNaturally: true,
      ...(pageResult.warning ? { warning: pageResult.warning } : {}),
    };
  }
}
