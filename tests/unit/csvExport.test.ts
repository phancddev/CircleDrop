import { describe, expect, it } from "vitest";
import {
  buildDiffCsv,
  buildFollowersCsv,
  buildFollowingCsv,
  buildSnapshotCsv,
  DEFAULT_DIFF_COLUMNS,
} from "@/storage/csvExport";
import { profileUrlFor } from "@/domain/normalize";

describe("csvExport", () => {
  it("escapes commas, quotes and newlines (RFC 4180)", () => {
    const csv = buildDiffCsv(
      {
        baselineSnapshotId: "b",
        currentSnapshotId: "c",
        baselineCreatedAt: 0,
        currentCreatedAt: 0,
        unfollowed: ['user"with"quote', "comma,name", "multi\nline"],
        newFollowers: [],
        newlyFollowing: [],
        noLongerFollowing: [],
        nonFollowers: [],
      },
      DEFAULT_DIFF_COLUMNS,
    );
    const lines = csv.split("\r\n");
    expect(lines[0]).toBe("username,category");
    expect(lines[1]).toBe('"user""with""quote",0');
    expect(lines[2]).toBe('"comma,name",1');
    expect(lines[3]).toBe('"multi\nline",2');
    expect(lines[4]).toBe("");
  });

  it("emits CRLF line endings", () => {
    const csv = buildDiffCsv(
      {
        baselineSnapshotId: "b",
        currentSnapshotId: "c",
        baselineCreatedAt: 0,
        currentCreatedAt: 0,
        unfollowed: ["a"],
        newFollowers: [],
        newlyFollowing: [],
        noLongerFollowing: [],
        nonFollowers: [],
      },
      DEFAULT_DIFF_COLUMNS,
    );
    expect(csv).toContain("\r\n");
    expect(csv.endsWith("\r\n")).toBe(true);
  });

  it("buildSnapshotCsv includes both relations", () => {
    const csv = buildSnapshotCsv([
      {
        snapshotId: "s",
        relation: "followers",
        username: "alice",
        profileUrl: profileUrlFor("alice"),
      },
      {
        snapshotId: "s",
        relation: "following",
        username: "bob",
        profileUrl: profileUrlFor("bob"),
        fullName: "Bob Roberts",
      },
    ]);
    expect(csv.split("\r\n")).toEqual([
      "username,profile_url,relation,full_name",
      "alice,https://www.instagram.com/alice/,followers,",
      "bob,https://www.instagram.com/bob/,following,Bob Roberts",
      "",
    ]);
  });

  it("buildFollowersCsv emits a re-importable followers list", () => {
    const csv = buildFollowersCsv([
      {
        snapshotId: "s",
        relation: "followers",
        username: "alice",
        profileUrl: profileUrlFor("alice"),
      },
      {
        snapshotId: "s",
        relation: "following",
        username: "bob",
        profileUrl: profileUrlFor("bob"),
      },
    ]);
    expect(csv.split("\r\n")).toEqual([
      "username,profile_url",
      "alice,https://www.instagram.com/alice/",
      "",
    ]);
  });

  it("buildFollowingCsv emits a re-importable following list", () => {
    const csv = buildFollowingCsv([
      {
        snapshotId: "s",
        relation: "followers",
        username: "alice",
        profileUrl: profileUrlFor("alice"),
      },
      {
        snapshotId: "s",
        relation: "following",
        username: "bob",
        profileUrl: profileUrlFor("bob"),
      },
    ]);
    expect(csv.split("\r\n")).toEqual([
      "username,profile_url",
      "bob,https://www.instagram.com/bob/",
      "",
    ]);
  });
});
