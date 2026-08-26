import { describe, expect, it } from "vitest";
import { parseGraphqlPage } from "@/scanner/graphqlAdapter";
import { describeError, ScannerError } from "@/scanner/scannerErrors";

const FOLLOWING_RESPONSE = {
  data: {
    user: {
      edge_follow: {
        count: 24,
        page_info: {
          has_next_page: true,
          end_cursor: "abc123",
        },
        edges: [
          {
            node: {
              id: "12345",
              username: "jane.doe",
              full_name: "Jane Doe",
              profile_pic_url: "https://example.test/p.jpg",
              follows_viewer: true,
              followed_by_viewer: false,
            },
          },
        ],
      },
    },
  },
};

const FOLLOWERS_RESPONSE = {
  data: {
    user: {
      edge_followed_by: {
        count: 1,
        page_info: {
          has_next_page: false,
          end_cursor: null,
        },
        edges: [
          {
            node: {
              id: "67890",
              username: "fan.one",
              full_name: null,
              profile_pic_url: null,
              follows_viewer: false,
              followed_by_viewer: true,
            },
          },
        ],
      },
    },
  },
};

describe("parseGraphqlPage", () => {
  it("parses a following page with cursor and count", () => {
    const page = parseGraphqlPage(FOLLOWING_RESPONSE, "following", "internal-graphql");
    expect(page.relation).toBe("following");
    expect(page.hasNextPage).toBe(true);
    expect(page.endCursor).toBe("abc123");
    expect(page.totalCount).toBe(24);
    expect(page.transport).toBe("internal-graphql");
    expect(page.nodes).toHaveLength(1);
    expect(page.nodes[0]).toMatchObject({
      id: "12345",
      username: "jane.doe",
      fullName: "Jane Doe",
      followsViewer: true,
    });
  });

  it("parses a followers page", () => {
    const page = parseGraphqlPage(FOLLOWERS_RESPONSE, "followers", "internal-graphql");
    expect(page.relation).toBe("followers");
    expect(page.hasNextPage).toBe(false);
    expect(page.endCursor).toBeUndefined();
    expect(page.nodes).toHaveLength(1);
    expect(page.nodes[0]).toMatchObject({
      username: "fan.one",
      followedByViewer: true,
      followsViewer: false,
    });
  });

  it("fails closed on schema drift", () => {
    try {
      parseGraphqlPage({ data: { user: {} } }, "following", "internal-graphql");
      throw new Error("should have thrown");
    } catch (err) {
      const meta = describeError(err);
      expect(meta.title).toBe("Instagram response shape changed");
      expect(err).toBeInstanceOf(ScannerError);
      expect((err as ScannerError).code).toBe("graphql-schema-drift");
      expect((err as ScannerError).retryable).toBe(false);
    }
  });

  it("rejects malformed root shape", () => {
    expect(() => parseGraphqlPage({ not: "instagram" }, "following", "internal-graphql")).toThrow();
  });
});
