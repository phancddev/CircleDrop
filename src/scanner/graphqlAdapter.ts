import { z } from "zod";
import type { ActiveInstagramAccount, ListPage, ProfileNode, Relation, Transport } from "@domain/types";
import { ScannerError } from "./scannerErrors";
import {
  buildGraphqlUrl,
  getQueryDefinition,
  isQueryVerified,
} from "./graphqlQueries";
import { diagnosticLog } from "@diagnostics/logger";

const ProfileNodeSchema = z
  .object({
    id: z.string().optional(),
    username: z.string().min(1),
    full_name: z.string().nullable().optional(),
    profile_pic_url: z.string().nullable().optional(),
    follows_viewer: z.boolean().optional(),
    followed_by_viewer: z.boolean().optional(),
  })
  .passthrough();

const EdgeSchema = z
  .object({
    node: ProfileNodeSchema,
  })
  .passthrough();

const PageInfoSchema = z
  .object({
    has_next_page: z.boolean(),
    end_cursor: z.string().nullable().optional(),
  })
  .passthrough();

const EdgeContainerSchema = z
  .object({
    count: z.number().optional(),
    page_info: PageInfoSchema,
    edges: z.array(EdgeSchema),
  })
  .passthrough();

const DataUserSchema = z
  .object({
    edge_follow: EdgeContainerSchema.optional(),
    edge_followed_by: EdgeContainerSchema.optional(),
  })
  .passthrough();

const RootSchema = z
  .object({
    data: z
      .object({
        user: DataUserSchema,
      })
      .passthrough(),
  })
  .passthrough();

/** Parsed container shape after schema validation. */
interface ParsedGraphqlPage {
  edges: { node: ProfileNode }[];
  pageInfo: { has_next_page: boolean; end_cursor?: string };
  count?: number;
}

export class InstagramInternalGraphqlAdapter {
  readonly transport: Transport = "internal-graphql";

  private fetchImpl: typeof fetch;
  private readonly maxRetries: number = 1;

  constructor(fetchImpl: typeof fetch = fetch.bind(globalThis)) {
    this.fetchImpl = fetchImpl;
  }

  async canScan(account: ActiveInstagramAccount): Promise<boolean> {
    if (!account.dsUserId) return false;
    return true;
  }

  /** For symmetry with the contract; checks registry `verified` flag too. */
  isQueryVerified(relation: Relation): boolean {
    return isQueryVerified(relation);
  }

  async readPage(input: {
    account: ActiveInstagramAccount;
    relation: Relation;
    cursor?: string;
    signal: AbortSignal;
  }): Promise<ListPage> {
    const { account, relation, cursor, signal } = input;
    if (!account.dsUserId) {
      throw new ScannerError("not-logged-in", "Missing ds_user_id; cannot call internal GraphQL.", {
        retryable: false,
      });
    }

    const definition = getQueryDefinition(relation);
    if (!definition.verified) {
      diagnosticLog("info", "graphql.skipped_unverified", { relation });
      throw new ScannerError(
        "graphql-hash-stale",
        `GraphQL query for ${relation} is not verified; use DOM fallback.`,
        { retryable: false },
      );
    }

    const url = buildGraphqlUrl(definition, account.dsUserId, cursor);
    diagnosticLog("info", "graphql.request_start", {
      relation,
      page: cursor ? "next" : "first",
      queryVerified: definition.verified,
    });
    let response: Response;
    try {
      response = await this.requestWithRetry(url, signal);
    } catch (err) {
      if (err instanceof ScannerError) throw err;
      diagnosticLog("warn", "graphql.network_error", {
        relation,
        message: stringifyError(err),
      });
      throw new ScannerError("graphql-network", stringifyError(err), {
        retryable: true,
        cause: err,
      });
    }

    if (response.status === 401 || response.status === 403) {
      diagnosticLog("warn", "graphql.auth_rejected", { relation, status: response.status });
      throw new ScannerError("graphql-auth", `Instagram rejected the request (${response.status}).`, {
        retryable: false,
      });
    }
    if (response.status === 429) {
      diagnosticLog("warn", "graphql.rate_limited", { relation, status: response.status });
      throw new ScannerError("graphql-rate-limit", "Instagram rate limit (HTTP 429).", {
        retryable: false,
      });
    }
    if (!response.ok) {
      diagnosticLog("warn", "graphql.http_error", { relation, status: response.status });
      throw new ScannerError(
        "graphql-network",
        `Internal GraphQL HTTP ${response.status} ${response.statusText}.`,
        { retryable: true },
      );
    }

    let json: unknown;
    try {
      json = await response.json();
    } catch (err) {
      throw new ScannerError("graphql-schema-drift", "Failed to decode JSON response.", {
        retryable: false,
        cause: err,
      });
    }

    const page = parseGraphqlPage(json, relation, this.transport);
    diagnosticLog("info", "graphql.page_parsed", {
      relation,
      count: page.nodes.length,
      hasNextPage: page.hasNextPage,
      totalCountPresent: typeof page.totalCount === "number",
    });
    return page;
  }

  private async requestWithRetry(url: string, signal: AbortSignal): Promise<Response> {
    let attempt = 0;
    let lastError: unknown = null;
    while (attempt <= this.maxRetries) {
      try {
        const response = await this.fetchImpl(url, {
          method: "GET",
          credentials: "include",
          headers: {
            "X-IG-App-ID": "936619743392459",
            "X-Requested-With": "XMLHttpRequest",
            Accept: "application/json",
          },
          signal,
        });
        if (response.ok || response.status === 401 || response.status === 403 || response.status === 429) {
          return response;
        }
        lastError = new Error(`HTTP ${response.status}`);
      } catch (err) {
        lastError = err;
      }
      attempt += 1;
      if (attempt <= this.maxRetries && signal.aborted === false) {
        await delay(250 * Math.pow(2, attempt - 1), signal);
      }
    }
    throw lastError instanceof Error ? lastError : new Error(String(lastError));
  }
}

function delay(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new ScannerError("aborted", "Scan aborted", { retryable: false }));
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

function stringifyError(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/**
 * Parse a GraphQL response into a ListPage. Validates with Zod and
 * fails closed on schema drift (no silent empty results).
 */
export function parseGraphqlPage(json: unknown, relation: Relation, transport: Transport): ListPage {
  const root = RootSchema.safeParse(json);
  if (!root.success) {
    throw new ScannerError("graphql-schema-drift", "GraphQL root shape unexpected.", {
      retryable: false,
      cause: root.error,
    });
  }

  const container = pickContainer(root.data.data.user, relation);
  if (!container) {
    throw new ScannerError(
      "graphql-schema-drift",
      `Missing ${relation} container at expected path; Instagram response shape changed.`,
      { retryable: false },
    );
  }

  const parsed = container as ParsedGraphqlPage;
  const nodes: ProfileNode[] = parsed.edges.map((e) => {
    const node = e.node as unknown as z.infer<typeof ProfileNodeSchema>;
    return {
    id: node.id,
    username: node.username,
    ...(node.full_name != null ? { fullName: node.full_name } : {}),
    ...(node.profile_pic_url != null ? { profilePictureUrl: node.profile_pic_url } : {}),
    ...(typeof node.follows_viewer === "boolean" ? { followsViewer: node.follows_viewer } : {}),
    ...(typeof node.followed_by_viewer === "boolean"
      ? { followedByViewer: node.followed_by_viewer }
      : {}),
  }});

  return {
    relation,
    nodes,
    hasNextPage: parsed.pageInfo.has_next_page === true,
    endCursor: parsed.pageInfo.end_cursor,
    ...(typeof parsed.count === "number" ? { totalCount: parsed.count } : {}),
    transport,
  };
}

function pickContainer(user: unknown, relation: Relation): ParsedGraphqlPage | null {
  const target = relation === "following" ? (user as { edge_follow?: unknown }).edge_follow : (user as { edge_followed_by?: unknown }).edge_followed_by;
  if (!target) return null;
  const parsed = EdgeContainerSchema.safeParse(target);
  if (!parsed.success) return null;
  const data = parsed.data;
  return {
    edges: data.edges.map((e) => ({ node: e.node as ProfileNode })),
    pageInfo: { has_next_page: data.page_info.has_next_page, end_cursor: data.page_info.end_cursor ?? undefined },
    ...(typeof data.count === "number" ? { count: data.count } : {}),
  };
}

export { getQueryDefinition };
