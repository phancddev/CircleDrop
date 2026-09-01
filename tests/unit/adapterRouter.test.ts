import { describe, expect, it, afterEach } from "vitest";
import type { ActiveInstagramAccount, ListPage, ScannerAdapter } from "@domain/types";
import { paginate } from "@/scanner/adapterRouter";
import { ScannerError } from "@/scanner/scannerErrors";
import { retryClock, waitForRetry } from "@/scanner/pageRetry";

const ACCOUNT: ActiveInstagramAccount = {
  username: "jane.doe",
  dsUserId: "1",
  userId: "1",
};

function page(args: { usernames?: string[]; hasNextPage?: boolean; endCursor?: string }): ListPage {
  const { usernames = [], hasNextPage = false, endCursor } = args;
  return {
    relation: "followers",
    nodes: usernames.map((username) => ({ username })),
    hasNextPage,
    ...(endCursor ? { endCursor } : {}),
    transport: "instagram-web-api",
  };
}

describe("paginate", () => {
  afterEach(() => {
    retryClock.wait = waitForRetry;
  });

  it("retries a failed page without advancing the cursor", async () => {
    retryClock.wait = async () => undefined;
    const cursors: Array<string | undefined> = [];
    let attempts = 0;
    const adapter: ScannerAdapter = {
      transport: "instagram-web-api",
      canScan: async () => true,
      readPage: async ({ cursor }) => {
        cursors.push(cursor);
        attempts += 1;
        if (attempts === 1) {
          throw new ScannerError("web-api-network", "timeout", { retryable: true });
        }
        if (cursor === undefined) {
          return page({ usernames: ["alice"], hasNextPage: true, endCursor: "c1" });
        }
        return page({ usernames: ["bob"], hasNextPage: false });
      },
    };

    const result = await paginate(adapter, "followers", ACCOUNT, new AbortController().signal);
    expect(result.members.map((m) => m.username).sort()).toEqual(["alice", "bob"]);
    expect(cursors).toEqual([undefined, undefined, "c1"]);
  });

  it("retries an empty page with a next cursor instead of skipping users", async () => {
    retryClock.wait = async () => undefined;
    const cursors: Array<string | undefined> = [];
    let attempts = 0;
    const adapter: ScannerAdapter = {
      transport: "instagram-web-api",
      canScan: async () => true,
      readPage: async ({ cursor }) => {
        cursors.push(cursor);
        attempts += 1;
        if (attempts < 3) {
          return page({ usernames: [], hasNextPage: true, endCursor: "c1" });
        }
        return page({ usernames: ["alice", "carol"], hasNextPage: false });
      },
    };

    const result = await paginate(adapter, "followers", ACCOUNT, new AbortController().signal);
    expect(result.members.map((m) => m.username).sort()).toEqual(["alice", "carol"]);
    expect(cursors.every((value) => value === undefined)).toBe(true);
    expect(attempts).toBe(3);
  });
});
