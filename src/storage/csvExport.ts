import type { ScanDiff, SnapshotMember } from "@domain/types";

/**
 * RFC 4180 CSV escaping. Quotes fields containing comma, quote, or
 * newline; doubles internal quotes; uses CRLF line endings.
 */

function escapeField(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function joinRow(fields: (string | number | null | undefined)[]): string {
  return fields.map(escapeField).join(",");
}

export interface DiffCsvColumn {
  header: string;
  value: (row: string, index: number) => string | number;
}

export function buildDiffCsv(diff: ScanDiff, columns: DiffCsvColumn[] = DEFAULT_DIFF_COLUMNS): string {
  const rows: string[] = [];
  rows.push(joinRow(columns.map((c) => c.header)));

  const allEntries: { row: string; column: keyof ScanDiff; idx: number }[] = [];
  for (const key of ["unfollowed", "newFollowers", "newlyFollowing", "noLongerFollowing", "nonFollowers"] as const) {
    diff[key].forEach((username, idx) => allEntries.push({ row: username, column: key, idx }));
  }
  for (const entry of allEntries) {
    rows.push(joinRow(columns.map((c) => c.value(entry.row, entry.idx))));
  }
  return rows.join("\r\n") + "\r\n";
}

export const DEFAULT_DIFF_COLUMNS: DiffCsvColumn[] = [
  { header: "username", value: (u) => u },
  { header: "category", value: (_u, i) => i.toString() },
];

export function buildSnapshotCsv(members: SnapshotMember[]): string {
  const rows: string[] = [];
  rows.push(joinRow(["username", "profile_url", "relation", "full_name"]));
  for (const m of members) {
    rows.push(joinRow([m.username, m.profileUrl, m.relation, m.fullName ?? ""]));
  }
  return rows.join("\r\n") + "\r\n";
}

/** Followers-only CSV that can be re-imported for a later compare. */
export function buildFollowersCsv(members: SnapshotMember[]): string {
  return buildRelationCsv(members, "followers");
}

/** Following-only CSV that can be re-imported for a later compare. */
export function buildFollowingCsv(members: SnapshotMember[]): string {
  return buildRelationCsv(members, "following");
}

function buildRelationCsv(members: SnapshotMember[], relation: "followers" | "following"): string {
  const rows: string[] = [joinRow(["username", "profile_url"])];
  for (const m of members) {
    if (m.relation !== relation) continue;
    rows.push(joinRow([m.username, m.profileUrl]));
  }
  return rows.join("\r\n") + "\r\n";
}
