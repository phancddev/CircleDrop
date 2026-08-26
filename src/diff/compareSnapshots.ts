import type { ScanDiff, SnapshotMember } from "@domain/types";

/**
 * Compute the diff between two snapshots per IMPLEMENTATION_PLAN §5:
 *
 *   unfollowed         = old.followers − current.followers
 *   newFollowers       = current.followers − old.followers
 *   newlyFollowing     = current.following − old.following
 *   noLongerFollowing  = old.following − current.following
 *   nonFollowers       = current.following − current.followers
 *
 * `unfollowed` is only a followers-list delta. People you follow who do
 * not follow you back live in `nonFollowers` and are never added to
 * `unfollowed` just because the follow is one-way.
 *
 * Inputs are expected to be pre-normalized (lower-case, no @). Returns
 * arrays of usernames sorted A–Z for deterministic UI rendering.
 */

export type DiffInput = Pick<SnapshotMember, "username">[];

export interface DiffComparisonResult {
  unfollowed: string[];
  newFollowers: string[];
  newlyFollowing: string[];
  noLongerFollowing: string[];
  nonFollowers: string[];
}

export function diffLists(baseline: DiffInput, current: DiffInput): DiffComparisonResult {
  const oldFollowers = new Set(baseline.map((m) => m.username));
  const newFollowers = new Set(current.map((m) => m.username));
  return {
    unfollowed: setDifference(oldFollowers, newFollowers),
    newFollowers: setDifference(newFollowers, oldFollowers),
    newlyFollowing: [],
    noLongerFollowing: [],
    nonFollowers: [],
  };
}

/**
 * Compute the four-relation diff in one shot. Callers should pass the
 * followers and following lists for both snapshots; outputs are
 * deterministic and sorted.
 */
export function diffRelations(
  baselineFollowers: string[],
  baselineFollowing: string[],
  currentFollowers: string[],
  currentFollowing: string[],
): DiffComparisonResult {
  const bf = new Set(baselineFollowers);
  const bg = new Set(baselineFollowing);
  const cf = new Set(currentFollowers);
  const cg = new Set(currentFollowing);
  return {
    unfollowed: setDifference(bf, cf),
    newFollowers: setDifference(cf, bf),
    newlyFollowing: setDifference(cg, bg),
    noLongerFollowing: setDifference(bg, cg),
    nonFollowers: setDifference(cg, cf),
  };
}

export function buildDiff(args: {
  baselineId: string;
  baselineCreatedAt: number;
  currentId: string;
  currentCreatedAt: number;
  baselineFollowers: string[];
  baselineFollowing: string[];
  currentFollowers: string[];
  currentFollowing: string[];
}): ScanDiff {
  const { baselineId, baselineCreatedAt, currentId, currentCreatedAt, ...lists } = args;
  const comparison = diffRelations(
    lists.baselineFollowers,
    lists.baselineFollowing,
    lists.currentFollowers,
    lists.currentFollowing,
  );
  return {
    baselineSnapshotId: baselineId,
    currentSnapshotId: currentId,
    baselineCreatedAt,
    currentCreatedAt,
    ...comparison,
  };
}

function setDifference(a: Set<string>, b: Set<string>): string[] {
  const result: string[] = [];
  for (const value of a) {
    if (!b.has(value)) result.push(value);
  }
  result.sort();
  return result;
}
