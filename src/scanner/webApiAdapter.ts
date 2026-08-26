import { z } from "zod";
import type {
  ActiveInstagramAccount,
  ListPage,
  ProfileNode,
  Relation,
  Transport,
} from "@domain/types";
import { diagnosticLog } from "@diagnostics/logger";
import { ScannerError } from "./scannerErrors";

const UserSchema = z
  .object({
    pk: z.union([z.string(), z.number()]).optional(),
    id: z.union([z.string(), z.number()]).optional(),
    username: z.string().min(1),
    full_name: z.string().nullable().optional(),
    profile_pic_url: z.string().nullable().optional(),
  })
  .passthrough();

const ResponseSchema = z
  .object({
    users: z.array(UserSchema),
    next_max_id: z.union([z.string(), z.number()]).nullable().optional(),
    status: z.string().optional(),
  })
  .passthrough();

const PAGE_SIZE = 50;

/** Same-origin list transport that never opens Instagram dialogs. */
export class InstagramWebApiAdapter {
  readonly transport: Transport = "instagram-web-api";
  private readonly fetchImpl: typeof globalThis.fetch;
  private readonly maxRetries = 1;

  constructor(fetchImpl: typeof globalThis.fetch = globalThis.fetch.bind(globalThis)) {
    this.fetchImpl = fetchImpl;
  }

  async canScan(account: ActiveInstagramAccount): Promise<boolean> {
    return Boolean(account.userId || account.dsUserId);
  }

  async readPage(input: {
    account: ActiveInstagramAccount;
    relation: Relation;
    cursor?: string;
    signal: AbortSignal;
  }): Promise<ListPage> {
    const { account, relation, cursor, signal } = input;
    // ds_user_id identifies the signed-in viewer and is safer than a
    // best-effort ID extracted from arbitrary profile-page scripts.
    const userId = account.dsUserId ?? account.userId;
    if (!userId) {
      throw new ScannerError("not-logged-in", "Instagram numeric account ID is unavailable.", {
        retryable: false,
      });
    }

    diagnosticLog("info", "web_api.request_start", {
      relation,
      page: cursor ? "next" : "first",
    });
    const response = await this.requestWithRetry(
      buildWebApiUrl(userId, relation, cursor),
      signal,
    );
    if (response.status === 401 || response.status === 403) {
      throw new ScannerError(
        "web-api-auth",
        `Instagram rejected the background list request (${response.status}).`,
        { retryable: false },
      );
    }
    if (response.status === 429) {
      throw new ScannerError("web-api-rate-limit", "Instagram rate limit (HTTP 429).", {
        retryable: false,
      });
    }
    if (!response.ok) {
      throw new ScannerError(
        "web-api-network",
        `Instagram list request failed (HTTP ${response.status}).`,
        { retryable: true },
      );
    }

    let json: unknown;
    try {
      json = await response.json();
    } catch (cause) {
      throw new ScannerError("web-api-schema-drift", "Instagram returned invalid JSON.", {
        retryable: false,
        cause,
      });
    }
    const page = parseWebApiPage(json, relation);
    diagnosticLog("info", "web_api.page_parsed", {
      relation,
      count: page.nodes.length,
      hasNextPage: page.hasNextPage,
    });
    return page;
  }

  private async requestWithRetry(url: string, signal: AbortSignal): Promise<Response> {
    let lastError: unknown;
    for (let attempt = 0; attempt <= this.maxRetries; attempt += 1) {
      try {
        const response = await this.fetchImpl(url, {
          method: "GET",
          credentials: "include",
          headers: {
            Accept: "application/json",
            "X-IG-App-ID": "936619743392459",
            "X-Requested-With": "XMLHttpRequest",
          },
          signal,
        });
        if (
          response.ok ||
          response.status === 401 ||
          response.status === 403 ||
          response.status === 429
        ) {
          return response;
        }
        lastError = new Error(`HTTP ${response.status}`);
      } catch (error) {
        lastError = error;
      }
      if (attempt < this.maxRetries && !signal.aborted) await wait(300, signal);
    }
    throw new ScannerError("web-api-network", errorText(lastError), {
      retryable: true,
      cause: lastError,
    });
  }
}

export function buildWebApiUrl(
  userId: string,
  relation: Relation,
  cursor?: string,
): string {
  const params = new URLSearchParams({
    count: String(PAGE_SIZE),
    search_surface: "follow_list_page",
  });
  if (cursor) params.set("max_id", cursor);
  return `/api/v1/friendships/${encodeURIComponent(userId)}/${relation}/?${params.toString()}`;
}

export function parseWebApiPage(json: unknown, relation: Relation): ListPage {
  const parsed = ResponseSchema.safeParse(json);
  if (!parsed.success) {
    throw new ScannerError(
      "web-api-schema-drift",
      "Instagram friendship-list response shape changed.",
      { retryable: false, cause: parsed.error },
    );
  }
  const cursor =
    parsed.data.next_max_id === null || parsed.data.next_max_id === undefined
      ? undefined
      : String(parsed.data.next_max_id);
  const nodes: ProfileNode[] = parsed.data.users.map((user) => {
    const rawId = user.pk ?? user.id;
    return {
      ...(rawId !== undefined ? { id: String(rawId) } : {}),
      username: user.username.toLowerCase(),
      ...(user.full_name ? { fullName: user.full_name } : {}),
      ...(user.profile_pic_url ? { profilePictureUrl: user.profile_pic_url } : {}),
    };
  });
  return {
    relation,
    nodes,
    hasNextPage: Boolean(cursor),
    ...(cursor ? { endCursor: cursor } : {}),
    transport: "instagram-web-api",
  };
}

function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = globalThis.setTimeout(resolve, ms);
    signal.addEventListener(
      "abort",
      () => {
        globalThis.clearTimeout(timer);
        reject(new ScannerError("aborted", "Scan aborted", { retryable: false }));
      },
      { once: true },
    );
  });
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
