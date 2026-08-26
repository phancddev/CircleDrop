import { describe, expect, it } from "vitest";
import { FOLLOWING_PAGE_1, FOLLOWERS_PAGE_1, FOLLOWING_MISSING_CURSOR } from "@/../tests/fixtures/graphql/followingFollowers";
import { parseGraphqlPage } from "@/scanner/graphqlAdapter";

describe("graphql fixtures", () => {
  it("parses following fixture", () => {
    const page = parseGraphqlPage(FOLLOWING_PAGE_1.json, "following", "internal-graphql");
    expect(page.nodes).toHaveLength(2);
    expect(page.nodes[0]?.username).toBe("alpha.user");
    expect(page.hasNextPage).toBe(true);
  });

  it("parses followers fixture", () => {
    const page = parseGraphqlPage(FOLLOWERS_PAGE_1.json, "followers", "internal-graphql");
    expect(page.nodes).toHaveLength(1);
    expect(page.nodes[0]?.username).toBe("fan.one");
    expect(page.hasNextPage).toBe(false);
  });

  it("detects missing cursor on has_next_page=true", () => {
    // Our parser tolerates missing cursor (sets endCursor to undefined),
    // and the adapter loop refuses to continue when endCursor is missing
    // but hasNextPage is true (graphql-schema-drift).
    const page = parseGraphqlPage(FOLLOWING_MISSING_CURSOR.json, "following", "internal-graphql");
    expect(page.hasNextPage).toBe(true);
    expect(page.endCursor).toBeUndefined();
  });
});
