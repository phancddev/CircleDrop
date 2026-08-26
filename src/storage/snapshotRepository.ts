import { getDb } from "./db";
import type {
  Account,
  Snapshot,
  SnapshotMember,
  ScanKind,
  ProfileNode,
  RelationScanResult,
  Transport,
} from "@domain/types";
import { normalizeUsername, profileUrlFor } from "@domain/normalize";

/** Stable id generator that does not require crypto.randomUUID. */
export function newId(prefix = "sn"): string {
  const ts = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${ts}_${rand}`;
}

export interface CommitSnapshotInput {
  account: Account;
  followers: RelationScanResult;
  following: RelationScanResult;
  status: Snapshot["status"];
  scannerVersion: string;
  failureReason?: string;
}

/**
 * Atomically write a snapshot and its members in a single transaction.
 * Per IMPLEMENTATION_PLAN §6, snapshots are only committed when both
 * relations ended naturally inside the freshness window — the caller
 * is responsible for that policy decision.
 */
export async function commitSnapshot(input: CommitSnapshotInput): Promise<Snapshot> {
  const { account, followers, following, status, scannerVersion, failureReason } = input;

  const snapshot: Snapshot = {
    id: newId("sn"),
    accountKey: account.key,
    username: account.username,
    createdAt: Date.now(),
    status,
    followersCount: countUnique(followers.members),
    followingCount: countUnique(following.members),
    scannerVersion,
    followersTransport: followers.transport,
    followingTransport: following.transport,
    relationScanStartedAt: {
      followers: followers.startedAt,
      following: following.startedAt,
    },
    relationScanEndedAt: {
      followers: followers.endedAt,
      following: following.endedAt,
    },
    ...(failureReason ? { failureReason } : {}),
  };

  await getDb().transaction("rw", [getDb().accounts, getDb().snapshots, getDb().snapshotMembers], async () => {
    await getDb().snapshots.add(snapshot);
    await getDb().snapshotMembers.bulkAdd(buildMemberRows(snapshot.id, "followers", followers.members));
    await getDb().snapshotMembers.bulkAdd(
      buildMemberRows(snapshot.id, "following", following.members),
    );
    await getDb().accounts.put({
      ...account,
      lastSeenAt: Date.now(),
    });
  });

  return snapshot;
}

export async function deleteSnapshot(snapshotId: string): Promise<void> {
  await getDb().transaction(
    "rw",
    [getDb().snapshots, getDb().snapshotMembers],
    async () => {
      await getDb().snapshots.delete(snapshotId);
      await getDb().snapshotMembers.where("snapshotId").equals(snapshotId).delete();
    },
  );
}

export async function clearAllSnapshots(): Promise<void> {
  await getDb().transaction(
    "rw",
    [getDb().snapshots, getDb().snapshotMembers, getDb().accounts],
    async () => {
      await getDb().snapshots.clear();
      await getDb().snapshotMembers.clear();
      await getDb().accounts.clear();
    },
  );
}

export async function listSnapshots(accountKey?: string): Promise<Snapshot[]> {
  const q = accountKey
    ? getDb().snapshots.where("accountKey").equals(accountKey)
    : getDb().snapshots.toCollection();
  const all = await q.reverse().sortBy("createdAt");
  return all;
}

/**
 * Returns the most recent `complete` snapshot for an account strictly
 * older than `beforeId`. Returns null if none exist.
 */
export async function findBaselineSnapshot(
  accountKey: string,
  beforeSnapshotId: string,
): Promise<Snapshot | null> {
  const current = await getDb().snapshots.get(beforeSnapshotId);
  if (!current || current.accountKey !== accountKey) return null;
  const all = await getDb()
    .snapshots.where("[accountKey+createdAt]")
    .between([accountKey, 0], [accountKey, Number.MAX_SAFE_INTEGER])
    .toArray();
  const complete = all
    .filter((s) => s.status === "complete" && s.createdAt < current.createdAt)
    .sort((a, b) => b.createdAt - a.createdAt);
  return complete[0] ?? null;
}

export async function getMembersFor(
  snapshotId: string,
  relation: ScanKind,
): Promise<SnapshotMember[]> {
  return getDb()
    .snapshotMembers.where("[snapshotId+relation]")
    .equals([snapshotId, relation])
    .toArray();
}

export function countUnique(nodes: ProfileNode[]): number {
  const seen = new Set<string>();
  for (const node of nodes) {
    seen.add(node.id ?? normalizeUsername(node.username));
  }
  return seen.size;
}

function buildMemberRows(
  snapshotId: string,
  relation: ScanKind,
  nodes: ProfileNode[],
): SnapshotMember[] {
  const seen = new Set<string>();
  const rows: SnapshotMember[] = [];
  for (const node of nodes) {
    const key = node.id ?? normalizeUsername(node.username);
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push({
      snapshotId,
      relation,
      username: normalizeUsername(node.username),
      profileUrl: profileUrlFor(node.username),
      ...(node.fullName ? { fullName: node.fullName } : {}),
      ...(node.profilePictureUrl ? { profilePictureUrl: node.profilePictureUrl } : {}),
    });
  }
  return rows;
}

/** Helper used by settings retention: delete snapshots older than cutoff. */
export async function purgeSnapshotsOlderThan(cutoffMs: number): Promise<number> {
  const ids: string[] = [];
  await getDb()
    .snapshots.where("createdAt")
    .below(cutoffMs)
    .each((s) => ids.push(s.id));
  if (!ids.length) return 0;
  await getDb().transaction(
    "rw",
    [getDb().snapshots, getDb().snapshotMembers],
    async () => {
      await getDb().snapshots.bulkDelete(ids);
      await getDb().snapshotMembers.where("snapshotId").anyOf(ids).delete();
    },
  );
  return ids.length;
}

/** Re-export transport type for callers. */
export type { Transport };
