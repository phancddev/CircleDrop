import type { ActiveInstagramAccount, ListPage, Relation, ScannerAdapter, Transport } from "@domain/types";
import { ScannerError, isFallbackEligible } from "./scannerErrors";
import * as pageRetry from "./pageRetry";
import type { InstagramInternalGraphqlAdapter } from "./graphqlAdapter";
import type { InstagramWebApiAdapter } from "./webApiAdapter";
import { driveDomScan, type DomAdapterOptions, type InstagramDomDialogAdapter } from "./dialogAdapter";
import { isQueryVerified } from "./graphqlQueries";
import { diagnosticLog } from "@diagnostics/logger";

export interface RouterOptions {
  webApi: InstagramWebApiAdapter;
  graphql: InstagramInternalGraphqlAdapter;
  domFactory: (relation: Relation) => InstagramDomDialogAdapter;
  onFallback?: (info: { relation: Relation; reason: string }) => void;
  onProgress?: (state: {
    relation: Relation;
    count: number;
    transport: Transport;
    iteration?: number;
    retryAttempt?: number;
    message?: string;
  }) => void;
  preferGraphql?: boolean;
  allowDomFallback?: boolean;
}

/**
 * Choose a transport for a given relation and read all pages.
 *
 * Tries the internal GraphQL adapter first when its query is verified.
 * On any fallback-eligible failure, switches ONCE to the DOM adapter.
 * The caller receives the resulting members + transport + a warning.
 */
export async function readAllPagesForRelation(args: {
  relation: Relation;
  account: ActiveInstagramAccount;
  signal: AbortSignal;
  options: RouterOptions;
}): Promise<{
  members: { username: string; fullName?: string; profilePictureUrl?: string; id?: string }[];
  transport: Transport;
  warning?: string;
}> {
  const { relation, account, signal, options } = args;
  const webApiEligible =
    options.preferGraphql !== false && (await options.webApi.canScan(account));
  const sessionAvailable = await options.graphql.canScan(account);
  const queryVerified = isQueryVerified(relation);
  const graphqlEligible =
    options.preferGraphql !== false &&
    sessionAvailable &&
    queryVerified;
  diagnosticLog("info", "transport.select", {
    relation,
    webApiEligible,
    preferGraphql: options.preferGraphql !== false,
    sessionAvailable,
    queryVerified,
    graphqlEligible,
  });

  if (webApiEligible) {
    try {
      const result = await paginate(options.webApi, relation, account, signal, options.onProgress);
      return { members: result.members, transport: "instagram-web-api" };
    } catch (err) {
      diagnosticLog("warn", "transport.web_api_failed", {
        relation,
        errorCode: err instanceof ScannerError ? err.code : "unknown",
      });
      if (!options.allowDomFallback && !graphqlEligible) throw err;
      options.onFallback?.({ relation, reason: stringifyError(err) });
    }
  }

  if (graphqlEligible) {
    try {
      const result = await paginate(options.graphql, relation, account, signal, options.onProgress);
      return { members: result.members, transport: "internal-graphql" };
    } catch (err) {
      if (!isFallbackEligible(err)) throw err;
      diagnosticLog("warn", "transport.graphql_fallback", {
        relation,
        errorCode: err instanceof ScannerError ? err.code : "unknown",
      });
      options.onFallback?.({ relation, reason: stringifyError(err) });
      return readAllPagesViaDom(relation, account, signal, options);
    }
  }

  if (options.allowDomFallback || options.preferGraphql === false) {
    return readAllPagesViaDom(relation, account, signal, options);
  }
  throw new ScannerError(
    "transport-unsupported",
    "Background API scanning is unavailable and UI fallback is disabled.",
    { retryable: true },
  );
}

async function readAllPagesViaDom(
  relation: Relation,
  _account: ActiveInstagramAccount,
  signal: AbortSignal,
  options: RouterOptions,
): Promise<{
  members: { username: string; fullName?: string; profilePictureUrl?: string; id?: string }[];
  transport: Transport;
  warning?: string;
}> {
  const dom = options.domFactory(relation);
  const outcome = await driveDomScan({
    adapter: dom,
    signal,
    onProgress: (state) =>
      options.onProgress?.({
        relation,
        count: state.count,
        transport: "instagram-dom",
        iteration: state.iteration,
      }),
  });
  diagnosticLog("info", "dom.scan_end", {
    relation,
    count: outcome.members.length,
    stopReason: outcome.stopReason,
    endedNaturally: outcome.endedNaturally,
  });

  if (signal.aborted) {
    throw new ScannerError("aborted", "Scan cancelled", { retryable: false });
  }
  if (outcome.stopReason === "challenge") {
    throw new ScannerError("dom-challenge-detected", "Instagram challenge detected", {
      retryable: false,
    });
  }
  if (outcome.stopReason === "timeout") {
    throw new ScannerError("dom-timeout", "DOM scan exceeded 10 minute safety cap.", {
      retryable: true,
    });
  }
  if (outcome.stopReason === "iterations") {
    throw new ScannerError(
      "incomplete-scan",
      "DOM scan reached iteration cap; list may be incomplete.",
      { retryable: true },
    );
  }
  if (outcome.stopReason !== "end-of-list" || !outcome.endedNaturally) {
    throw new ScannerError(
      "incomplete-scan",
      `DOM scan ended unexpectedly (${outcome.stopReason}).`,
      { retryable: true },
    );
  }

  return {
    members: outcome.members.map((m) => ({
      username: m.username,
      ...(m.fullName ? { fullName: m.fullName } : {}),
      ...(m.profilePictureUrl ? { profilePictureUrl: m.profilePictureUrl } : {}),
    })),
    transport: "instagram-dom",
  };
}

export async function paginate(
  adapter: ScannerAdapter,
  relation: Relation,
  account: ActiveInstagramAccount,
  signal: AbortSignal,
  onProgress?: (s: {
    relation: Relation;
    count: number;
    transport: Transport;
    retryAttempt?: number;
    message?: string;
  }) => void,
): Promise<{ members: { username: string; fullName?: string; profilePictureUrl?: string; id?: string }[] }> {
  const dedupe = new Map<string, { username: string; fullName?: string; profilePictureUrl?: string; id?: string }>();
  let cursor: string | undefined;
  let pageCount = 0;

  do {
    if (signal.aborted) {
      throw new ScannerError("aborted", "Scan cancelled", { retryable: false });
    }
    const page = await pageRetry.withPageRetries({
      signal,
      run: async (): Promise<ListPage> => {
        const next = await adapter.readPage({ account, relation, cursor, signal });
        validatePageRelation(next, relation);
        if (next.nodes.length === 0 && next.hasNextPage) {
          throw pageRetry.emptyPageWithCursorError();
        }
        return next;
      },
      onRetry: ({ attempt, remaining, delayMs, error }) => {
        diagnosticLog("warn", "transport.page_retry", {
          relation,
          transport: adapter.transport,
          attempt,
          remaining,
          delayMs,
          errorCode: error instanceof ScannerError ? error.code : "unknown",
        });
        onProgress?.({
          relation,
          count: dedupe.size,
          transport: adapter.transport,
          retryAttempt: attempt,
          message: `Retrying a failed page (${attempt}/${pageRetry.PAGE_FETCH_ATTEMPTS}) so users are not skipped…`,
        });
      },
    });
    for (const node of page.nodes) {
      const key = node.id ?? node.username.toLowerCase();
      if (!dedupe.has(key)) {
        dedupe.set(key, {
          username: node.username.toLowerCase(),
          ...(node.id ? { id: node.id } : {}),
          ...(node.fullName ? { fullName: node.fullName } : {}),
          ...(node.profilePictureUrl ? { profilePictureUrl: node.profilePictureUrl } : {}),
        });
      }
    }
    onProgress?.({
      relation,
      count: dedupe.size,
      transport: page.transport,
    });
    if (page.hasNextPage && !page.endCursor) {
      throw new ScannerError(
        "graphql-schema-drift",
        "hasNextPage=true but endCursor missing; refusing to loop.",
        { retryable: false },
      );
    }
    cursor = page.hasNextPage ? page.endCursor : undefined;
    pageCount += 1;
    if (cursor) await paginationDelay(signal);
  } while (cursor && pageCount < 10_000);

  if (cursor) {
    throw new ScannerError(
      "incomplete-scan",
      "Pagination safety cap reached before Instagram indicated the end of the list.",
      { retryable: true },
    );
  }

  return { members: Array.from(dedupe.values()) };
}

function paginationDelay(signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const ms = 350 + Math.floor(Math.random() * 250);
    const timer = globalThis.setTimeout(resolve, ms);
    signal.addEventListener(
      "abort",
      () => {
        globalThis.clearTimeout(timer);
        reject(new ScannerError("aborted", "Scan cancelled", { retryable: false }));
      },
      { once: true },
    );
  });
}

function validatePageRelation(page: { relation: Relation }, expected: Relation): void {
  if (page.relation !== expected) {
    throw new ScannerError(
      "graphql-schema-drift",
      `Page returned relation=${page.relation}, expected ${expected}.`,
      { retryable: false },
    );
  }
}

function stringifyError(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export type { DomAdapterOptions };
