import type { Transport, Relation } from "@domain/types";

/**
 * Query definition registry.
 *
 * Per IMPLEMENTATION_PLAN §3, we MUST NOT hard-code query hashes from
 * the Edvin reference. Instead the agent verifies each query in the
 * real Instagram Web session and registers the discovered hash with
 * `verifiedAt`. While a query is `verified: false`, the adapter must
 * not call it and the adapter router must use the DOM fallback.
 */

export interface GraphqlQueryDefinition {
  relation: Relation;
  /** Internal endpoint URL template; `{variables}` is JSON-encoded. */
  endpoint: string;
  /** Persisted query hash, also known as `query_hash`. */
  hash: string;
  /** JSON path inside the response to the page-info container. */
  responsePath: string;
  /** ISO date when this hash was last confirmed against real Instagram. */
  verifiedAt: string | null;
  /** Instagram app version observed at verify time. */
  appVersionObserved: string | null;
  /** Whether the agent has manually confirmed this query is still working. */
  verified: boolean;
  /** Optional note explaining the verification source. */
  notes?: string;
}

/**
 * Registry of discovered GraphQL queries.
 *
 * IMPORTANT: hashes here are placeholders until the discovery protocol
 * (see IMPLEMENTATION_PLAN §10 / Milestone 3) records real values with
 * `verifiedAt`. While `verified === false`, the adapter is disabled.
 */
export const GRAPHQL_QUERY_REGISTRY: Record<Relation, GraphqlQueryDefinition> = {
  following: {
    relation: "following",
    endpoint: "https://www.instagram.com/graphql/query/",
    hash: "PLACEHOLDER_FOLLOWING_HASH",
    responsePath: "data.user.edge_follow",
    verifiedAt: null,
    appVersionObserved: null,
    verified: false,
    notes:
      "Pending discovery: capture query_hash from Network tab on instagram.com/<username>/ when following dialog loads.",
  },
  followers: {
    relation: "followers",
    endpoint: "https://www.instagram.com/graphql/query/",
    hash: "PLACEHOLDER_FOLLOWERS_HASH",
    responsePath: "data.user.edge_followed_by",
    verifiedAt: null,
    appVersionObserved: null,
    verified: false,
    notes:
      "Pending discovery: capture query_hash from Network tab on instagram.com/<username>/ when followers dialog loads.",
  },
};

export function isQueryVerified(relation: Relation): boolean {
  return GRAPHQL_QUERY_REGISTRY[relation].verified;
}

export function getQueryDefinition(relation: Relation): GraphqlQueryDefinition {
  return GRAPHQL_QUERY_REGISTRY[relation];
}

/**
 * Variables for a typical Edvin-style request:
 *   variables = { id, first: 24, after }
 * `first` is the page size. Cursor is empty for the first page.
 */
export function buildGraphqlVariables(
  dsUserId: string,
  cursor: string | undefined,
): Record<string, string | number> {
  return {
    id: dsUserId,
    first: 24,
    after: cursor ?? "",
  };
}

export function buildGraphqlUrl(definition: GraphqlQueryDefinition, dsUserId: string, cursor?: string): string {
  const variables = JSON.stringify(buildGraphqlVariables(dsUserId, cursor));
  const params = new URLSearchParams({
    query_hash: definition.hash,
    variables,
  });
  return `${definition.endpoint}?${params.toString()}`;
}

export type TransportKind = Transport;
