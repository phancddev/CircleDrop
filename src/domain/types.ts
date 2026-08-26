/**
 * Domain types for CircleDrop.
 * See IMPLEMENTATION_PLAN §5.
 */

export type Relation = "followers" | "following";

export type Transport = "instagram-web-api" | "internal-graphql" | "instagram-dom";

export type SnapshotStatus = "complete" | "partial" | "failed";

export type ScanKind = Relation;

export interface Account {
  /** Instagram numeric user ID if known; fallback: normalized username. */
  key: string;
  username: string;
  lastSeenAt: number;
}

export interface ProfileNode {
  id?: string;
  username: string;
  fullName?: string;
  profilePictureUrl?: string;
  followsViewer?: boolean;
  followedByViewer?: boolean;
}

export interface ListPage {
  relation: Relation;
  nodes: ProfileNode[];
  hasNextPage: boolean;
  endCursor?: string;
  totalCount?: number;
  transport: Transport;
}

export interface ActiveInstagramAccount {
  /** Best-effort stable identity (numeric ID if available, else normalized username). */
  userId?: string;
  username: string;
  /** Sourced from in-memory document.cookie read; never persisted. */
  dsUserId?: string;
}

export interface ScannerAdapter {
  readonly transport: Transport;
  canScan(account: ActiveInstagramAccount): Promise<boolean>;
  readPage(input: {
    account: ActiveInstagramAccount;
    relation: Relation;
    cursor?: string;
    signal: AbortSignal;
  }): Promise<ListPage>;
}

export interface RelationScanResult {
  relation: Relation;
  members: ProfileNode[];
  transport: Transport;
  startedAt: number;
  endedAt: number;
  /** Whether the source adapter believed the page stream ended naturally. */
  endedNaturally: boolean;
  warning?: string;
}

export interface ScanSessionResult {
  accountKey: string;
  username: string;
  startedAt: number;
  endedAt: number;
  followers: RelationScanResult;
  following: RelationScanResult;
  warnings: string[];
  /** True only when both relations completed inside the freshness window. */
  isComplete: boolean;
}

export interface Snapshot {
  id: string;
  accountKey: string;
  username: string;
  createdAt: number;
  status: SnapshotStatus;
  followersCount: number;
  followingCount: number;
  scannerVersion: string;
  followersTransport: Transport;
  followingTransport: Transport;
  relationScanStartedAt: { followers: number; following: number };
  relationScanEndedAt: { followers: number; following: number };
  failureReason?: string;
}

export interface SnapshotMember {
  snapshotId: string;
  relation: ScanKind;
  /** lower-case, no @, deduplicated. */
  username: string;
  profileUrl: string;
  fullName?: string;
  profilePictureUrl?: string;
}

export interface ScanDiff {
  baselineSnapshotId: string;
  currentSnapshotId: string;
  baselineCreatedAt: number;
  currentCreatedAt: number;
  unfollowed: string[];
  newFollowers: string[];
  newlyFollowing: string[];
  noLongerFollowing: string[];
  nonFollowers: string[];
}

export type ThemeMode = "system" | "light" | "dark";

export interface AppSettings {
  theme: ThemeMode;
  notificationsEnabled: boolean;
  retentionMonths: number | "forever";
  keepPartialSnapshots: boolean;
  activeTransport: "auto" | "instagram-dom";
}
