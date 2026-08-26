/**
 * Redacted fixtures of Instagram internal GraphQL responses.
 *
 * These fixtures contain only the fields CircleDrop actually reads.
 * Real responses include many more fields (profile_pic_url variants,
 * mutual follows, friendship status, etc.) that are not represented
 * here. Tests must not depend on any field outside of ProfileNode +
 * page info.
 */

import type { Relation } from "@/domain/types";

export interface FixturePage {
  fixtureName: string;
  relation: Relation;
  json: unknown;
}

export const FOLLOWING_PAGE_1: FixturePage = {
  fixtureName: "following-page-1",
  relation: "following",
  json: {
    data: {
      user: {
        edge_follow: {
          count: 48,
          page_info: {
            has_next_page: true,
            end_cursor: "QVFENDM5NjI0MzEzNTY3OTQ5MzpBN0Y5QTk0N0E0QzE5QzE0NDg0",
          },
          edges: [
            {
              node: {
                id: "1001",
                username: "alpha.user",
                full_name: "Alpha User",
                profile_pic_url: "https://redacted.test/profile_1.jpg",
                follows_viewer: true,
                followed_by_viewer: false,
              },
            },
            {
              node: {
                id: "1002",
                username: "beta.user",
                full_name: "Beta User",
                profile_pic_url: "https://redacted.test/profile_2.jpg",
                follows_viewer: false,
                followed_by_viewer: true,
              },
            },
          ],
        },
      },
    },
  },
};

export const FOLLOWING_PAGE_2: FixturePage = {
  fixtureName: "following-page-2-last",
  relation: "following",
  json: {
    data: {
      user: {
        edge_follow: {
          count: 50,
          page_info: {
            has_next_page: false,
            end_cursor: null,
          },
          edges: [
            {
              node: {
                id: "1099",
                username: "zeta.user",
                full_name: "Zeta User",
                profile_pic_url: "https://redacted.test/profile_99.jpg",
                follows_viewer: true,
                followed_by_viewer: false,
              },
            },
          ],
        },
      },
    },
  },
};

export const FOLLOWERS_PAGE_1: FixturePage = {
  fixtureName: "followers-page-1",
  relation: "followers",
  json: {
    data: {
      user: {
        edge_followed_by: {
          count: 12,
          page_info: {
            has_next_page: false,
            end_cursor: null,
          },
          edges: [
            {
              node: {
                id: "2001",
                username: "fan.one",
                full_name: "Fan One",
                profile_pic_url: "https://redacted.test/fan_1.jpg",
                follows_viewer: false,
                followed_by_viewer: true,
              },
            },
          ],
        },
      },
    },
  },
};

export const FOLLOWING_SCHEMA_DRIFT: FixturePage = {
  fixtureName: "following-schema-drift",
  relation: "following",
  json: {
    data: {
      user: {
        // Instagram moved the container under a new key.
        following: {
          edges: [],
          page_info: { has_next_page: false, end_cursor: null },
        },
      },
    },
  },
};

export const FOLLOWING_MISSING_CURSOR: FixturePage = {
  fixtureName: "following-missing-cursor",
  relation: "following",
  json: {
    data: {
      user: {
        edge_follow: {
          count: 1,
          page_info: {
            has_next_page: true,
            // end_cursor intentionally missing
          },
          edges: [
            {
              node: {
                id: "9999",
                username: "lonely",
                full_name: null,
                profile_pic_url: null,
              },
            },
          ],
        },
      },
    },
  },
};

export const ALL_FIXTURES: FixturePage[] = [
  FOLLOWING_PAGE_1,
  FOLLOWING_PAGE_2,
  FOLLOWERS_PAGE_1,
  FOLLOWING_SCHEMA_DRIFT,
  FOLLOWING_MISSING_CURSOR,
];
