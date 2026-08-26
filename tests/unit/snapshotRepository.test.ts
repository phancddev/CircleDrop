import { describe, expect, it, beforeEach, afterEach } from "vitest";
import {
  commitSnapshot,
  deleteSnapshot,
  listSnapshots,
  clearAllSnapshots,
  findBaselineSnapshot,
  getMembersFor,
  newId,
  purgeSnapshotsOlderThan,
} from "@/storage/snapshotRepository";
import { setDbFactory, resetDbForTests, CircleDropDB } from "@/storage/db";
import type { Account, RelationScanResult } from "@/domain/types";

const TEST_ACCOUNT: Account = {
  key: "999",
  username: "testuser",
  lastSeenAt: Date.now(),
};

function relation(relation: "followers" | "following", names: string[]): RelationScanResult {
  return {
    relation,
    members: names.map((username) => ({ username })),
    transport: "internal-graphql",
    startedAt: Date.now(),
    endedAt: Date.now(),
    endedNaturally: true,
  };
}

describe("snapshotRepository", () => {
  beforeEach(async () => {
    setDbFactory(() => new CircleDropDB(`test-${newId("db")}`));
    await clearAllSnapshots();
  });

  afterEach(() => {
    resetDbForTests();
  });

  it("commits a snapshot with members in a transaction", async () => {
    const snap = await commitSnapshot({
      account: TEST_ACCOUNT,
      followers: relation("followers", ["alice", "bob"]),
      following: relation("following", ["bob", "carol"]),
      status: "complete",
      scannerVersion: "test-1",
    });

    expect(snap.id).toMatch(/^sn_/);
    expect(snap.status).toBe("complete");
    expect(snap.followersCount).toBe(2);
    expect(snap.followingCount).toBe(2);

    const f = await getMembersFor(snap.id, "followers");
    const g = await getMembersFor(snap.id, "following");
    expect(f.map((m) => m.username).sort()).toEqual(["alice", "bob"]);
    expect(g.map((m) => m.username).sort()).toEqual(["bob", "carol"]);
  });

  it("dedupes members across pages", async () => {
    const snap = await commitSnapshot({
      account: TEST_ACCOUNT,
      followers: relation("followers", ["alice", "alice", "Alice", "bob"]),
      following: relation("following", []),
      status: "complete",
      scannerVersion: "test-1",
    });
    const f = await getMembersFor(snap.id, "followers");
    expect(f.map((m) => m.username)).toEqual(["alice", "bob"]);
    expect(snap.followersCount).toBe(2);
  });

  it("lists snapshots newest-first", async () => {
    const a = await commitSnapshot({
      account: TEST_ACCOUNT,
      followers: relation("followers", ["x"]),
      following: relation("following", []),
      status: "complete",
      scannerVersion: "v",
    });
    const b = await commitSnapshot({
      account: TEST_ACCOUNT,
      followers: relation("followers", ["y"]),
      following: relation("following", []),
      status: "complete",
      scannerVersion: "v",
    });
    const list = await listSnapshots(TEST_ACCOUNT.key);
    expect(list.map((s) => s.id)).toEqual([b.id, a.id]);
  });

  it("findBaselineSnapshot returns the most recent complete earlier snapshot", async () => {
    const older = await commitSnapshot({
      account: TEST_ACCOUNT,
      followers: relation("followers", ["a"]),
      following: relation("following", []),
      status: "complete",
      scannerVersion: "v",
    });
    const newer = await commitSnapshot({
      account: TEST_ACCOUNT,
      followers: relation("followers", ["a", "b"]),
      following: relation("following", []),
      status: "complete",
      scannerVersion: "v",
    });
    const baseline = await findBaselineSnapshot(TEST_ACCOUNT.key, newer.id);
    expect(baseline?.id).toBe(older.id);
  });

  it("findBaselineSnapshot ignores partial snapshots", async () => {
    const old = await commitSnapshot({
      account: TEST_ACCOUNT,
      followers: relation("followers", ["a"]),
      following: relation("following", []),
      status: "complete",
      scannerVersion: "v",
    });
    const newer = await commitSnapshot({
      account: TEST_ACCOUNT,
      followers: relation("followers", ["a", "b"]),
      following: relation("following", []),
      status: "partial",
      scannerVersion: "v",
    });
    const baseline = await findBaselineSnapshot(TEST_ACCOUNT.key, newer.id);
    expect(baseline?.id).toBe(old.id);
  });

  it("findBaselineSnapshot isolates accounts", async () => {
    await commitSnapshot({
      account: { key: "1", username: "alpha", lastSeenAt: Date.now() },
      followers: relation("followers", ["x"]),
      following: relation("following", []),
      status: "complete",
      scannerVersion: "v",
    });
    const beta = await commitSnapshot({
      account: { key: "2", username: "beta", lastSeenAt: Date.now() },
      followers: relation("followers", ["y"]),
      following: relation("following", []),
      status: "complete",
      scannerVersion: "v",
    });
    const baseline = await findBaselineSnapshot("2", beta.id);
    expect(baseline).toBeNull();
  });

  it("deleteSnapshot removes members", async () => {
    const snap = await commitSnapshot({
      account: TEST_ACCOUNT,
      followers: relation("followers", ["a"]),
      following: relation("following", ["b"]),
      status: "complete",
      scannerVersion: "v",
    });
    await deleteSnapshot(snap.id);
    const list = await listSnapshots(TEST_ACCOUNT.key);
    expect(list).toEqual([]);
    expect(await getMembersFor(snap.id, "followers")).toEqual([]);
    expect(await getMembersFor(snap.id, "following")).toEqual([]);
  });

  it("purgeSnapshotsOlderThan removes only old entries", async () => {
    const old = await commitSnapshot({
      account: TEST_ACCOUNT,
      followers: relation("followers", ["old"]),
      following: relation("following", []),
      status: "complete",
      scannerVersion: "v",
    });
    // Backdate
    const db = (await import("@/storage/db")).getDb();
    await db.snapshots.update(old.id, { createdAt: Date.now() - 90 * 86_400_000 });
    const recent = await commitSnapshot({
      account: TEST_ACCOUNT,
      followers: relation("followers", ["new"]),
      following: relation("following", []),
      status: "complete",
      scannerVersion: "v",
    });
    const removed = await purgeSnapshotsOlderThan(Date.now() - 30 * 86_400_000);
    expect(removed).toBe(1);
    const remaining = await listSnapshots(TEST_ACCOUNT.key);
    expect(remaining.map((s) => s.id)).toEqual([recent.id]);
  });
});
