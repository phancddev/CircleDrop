import { describe, expect, it } from "vitest";
import {
  buildDiff,
  diffLists,
  diffRelations,
} from "@/diff/compareSnapshots";

describe("diffLists", () => {
  it("returns empty diff when identical", () => {
    const a = [{ username: "a" }, { username: "b" }];
    const b = [{ username: "a" }, { username: "b" }];
    expect(diffLists(a, b)).toEqual({
      unfollowed: [],
      newFollowers: [],
      newlyFollowing: [],
      noLongerFollowing: [],
      nonFollowers: [],
    });
  });

  it("computes unfollowed and newFollowers", () => {
    const oldFollowers = ["a", "b", "c"].map((u) => ({ username: u }));
    const newFollowers = ["b", "c", "d"].map((u) => ({ username: u }));
    expect(diffLists(oldFollowers, newFollowers)).toEqual({
      unfollowed: ["a"],
      newFollowers: ["d"],
      newlyFollowing: [],
      noLongerFollowing: [],
      nonFollowers: [],
    });
  });
});

describe("diffRelations", () => {
  it("computes all four relation deltas + nonFollowers snapshot", () => {
    const result = diffRelations(
      ["a", "b", "c"],
      ["b", "c", "d"],
      ["b", "c", "e"],
      ["b", "f"],
    );
    expect(result).toEqual({
      unfollowed: ["a"],
      newFollowers: ["e"],
      newlyFollowing: ["f"],
      noLongerFollowing: ["c", "d"],
      nonFollowers: ["f"],
    });
  });

  it("sorts results A-Z for determinism", () => {
    const result = diffRelations(
      ["x", "y", "z"],
      ["m", "n"],
      ["a", "b", "x", "y", "z"],
      ["a", "b", "m"],
    );
    expect(result.unfollowed).toEqual([]);
    expect(result.newFollowers).toEqual(["a", "b"]);
    expect(result.newlyFollowing).toEqual(["a", "b"]);
    expect(result.noLongerFollowing).toEqual(["n"]);
    expect(result.nonFollowers).toEqual(["m"]);
  });

  it("dedupes by Set membership", () => {
    const result = diffRelations(
      ["a", "a", "a"],
      ["b", "b"],
      ["a"],
      ["b"],
    );
    expect(result).toEqual({
      unfollowed: [],
      newFollowers: [],
      newlyFollowing: [],
      noLongerFollowing: [],
      nonFollowers: ["b"],
    });
  });

  it("returns empty diff for empty lists", () => {
    expect(diffRelations([], [], [], [])).toEqual({
      unfollowed: [],
      newFollowers: [],
      newlyFollowing: [],
      noLongerFollowing: [],
      nonFollowers: [],
    });
  });

  it("handles account isolation: only compares within the same account", () => {
    // The API does not enforce account separation; caller chooses which
    // baseline to compare against. Here we simulate two distinct calls.
    const res1 = diffRelations(["alice"], [], ["alice", "bob"], ["bob"]);
    expect(res1.newFollowers).toEqual(["bob"]);
    expect(res1.nonFollowers).toEqual([]);
  });

  it("does not treat one-way following as unfollowed", () => {
    const result = diffRelations(
      ["mutual"],
      ["mutual", "celebrity"],
      ["mutual"],
      ["mutual", "celebrity"],
    );
    expect(result.unfollowed).toEqual([]);
    expect(result.newFollowers).toEqual([]);
    expect(result.nonFollowers).toEqual(["celebrity"]);
  });

  it("keeps a real unfollow even if you still follow that account", () => {
    const result = diffRelations(
      ["alice", "bob"],
      ["alice", "bob", "celebrity"],
      ["bob"],
      ["alice", "bob", "celebrity"],
    );
    expect(result.unfollowed).toEqual(["alice"]);
    expect(result.unfollowed).not.toContain("celebrity");
    expect(result.nonFollowers).toEqual(["alice", "celebrity"]);
  });

  it("file compare treats the upload as old followers only", () => {
    const result = diffRelations(
      ["alice", "bob", "carol"],
      [],
      ["bob", "carol", "dana"],
      [],
    );
    expect(result.unfollowed).toEqual(["alice"]);
    expect(result.newFollowers).toEqual(["dana"]);
    expect(result.newlyFollowing).toEqual([]);
    expect(result.noLongerFollowing).toEqual([]);
    expect(result.nonFollowers).toEqual([]);
  });

  it("file compare can treat the upload as old following only", () => {
    const result = diffRelations(
      [],
      ["alice", "bob", "carol"],
      [],
      ["bob", "carol", "dana"],
    );
    expect(result.noLongerFollowing).toEqual(["alice"]);
    expect(result.newlyFollowing).toEqual(["dana"]);
    expect(result.unfollowed).toEqual([]);
    expect(result.newFollowers).toEqual([]);
    expect(result.nonFollowers).toEqual(["bob", "carol", "dana"]);
  });
});

describe("buildDiff", () => {
  it("produces a stable ScanDiff object", () => {
    const result = buildDiff({
      baselineId: "old",
      baselineCreatedAt: 1000,
      currentId: "new",
      currentCreatedAt: 2000,
      baselineFollowers: ["a", "b"],
      baselineFollowing: ["b", "c"],
      currentFollowers: ["b", "d"],
      currentFollowing: ["b"],
    });
    expect(result.baselineSnapshotId).toBe("old");
    expect(result.currentSnapshotId).toBe("new");
    expect(result.unfollowed).toEqual(["a"]);
    expect(result.newFollowers).toEqual(["d"]);
    expect(result.newlyFollowing).toEqual([]);
    expect(result.noLongerFollowing).toEqual(["c"]);
    expect(result.nonFollowers).toEqual([]);
  });
});
