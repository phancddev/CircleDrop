import { describe, expect, it } from "vitest";
import { buildWebApiUrl, parseWebApiPage } from "@/scanner/webApiAdapter";
import { ScannerError } from "@/scanner/scannerErrors";

describe("InstagramWebApiAdapter", () => {
  it("builds a same-origin paginated friendship URL", () => {
    expect(buildWebApiUrl("123", "followers", "next cursor")).toBe(
      "/api/v1/friendships/123/followers/?count=50&search_surface=follow_list_page&max_id=next+cursor",
    );
  });

  it("parses users and next_max_id", () => {
    const page = parseWebApiPage(
      {
        users: [{
          pk: "7",
          username: "Jane.Doe",
          full_name: "Jane Doe",
          profile_pic_url: "https://example.test/p.jpg",
        }],
        next_max_id: "cursor-2",
        status: "ok",
      },
      "followers",
    );
    expect(page.transport).toBe("instagram-web-api");
    expect(page.hasNextPage).toBe(true);
    expect(page.endCursor).toBe("cursor-2");
    expect(page.nodes[0]).toMatchObject({ id: "7", username: "jane.doe" });
  });

  it("ends naturally when next_max_id is absent", () => {
    const page = parseWebApiPage({ users: [], status: "ok" }, "following");
    expect(page.hasNextPage).toBe(false);
  });

  it("fails closed on schema drift", () => {
    expect(() => parseWebApiPage({ items: [] }, "followers")).toThrow(ScannerError);
  });
});
