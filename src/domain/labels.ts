import type { Relation, Transport, SnapshotStatus, ScanDiff } from "./types";

export function relationLabel(relation: Relation): string {
  return relation === "followers" ? "Followers" : "Following";
}

export function transportLabel(transport: Transport): string {
  if (transport === "instagram-web-api") return "Background API";
  return transport === "internal-graphql" ? "Internal GraphQL" : "Instagram UI";
}

export function statusLabel(status: SnapshotStatus): string {
  switch (status) {
    case "complete":
      return "Complete";
    case "partial":
      return "Partial";
    case "failed":
      return "Failed";
  }
}

export function formatRelativeTime(timestamp: number, now = Date.now()): string {
  const diffMs = now - timestamp;
  if (diffMs < 0) return "in the future";
  const seconds = Math.floor(diffMs / 1000);
  if (seconds < 30) return "just now";
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} d ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months} mo ago`;
  const years = Math.floor(days / 365);
  return `${years} y ago`;
}

export function formatDateTime(timestamp: number): string {
  const d = new Date(timestamp);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const mi = String(d.getMinutes()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd} ${hh}:${mi}`;
}

export function diffSummary(diff: ScanDiff | null): string {
  if (!diff) return "No previous snapshot";
  const parts: string[] = [];
  if (diff.unfollowed.length) parts.push(`${diff.unfollowed.length} unfollowed`);
  if (diff.newFollowers.length) parts.push(`${diff.newFollowers.length} new followers`);
  if (diff.newlyFollowing.length) parts.push(`${diff.newlyFollowing.length} new following`);
  if (diff.noLongerFollowing.length)
    parts.push(`${diff.noLongerFollowing.length} stopped following`);
  return parts.length === 0 ? "No changes" : parts.join(" · ");
}
