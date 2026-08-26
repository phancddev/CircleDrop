import { useMemo, useState } from "react";
import type { ScanDiff, Snapshot } from "@domain/types";
import { formatDateTime, diffSummary } from "@domain/labels";
import { IconExport, IconTrash } from "./icons";
import { confirmDestructive } from "./confirm";

export interface HistoryProps {
  snapshots: Snapshot[];
  diffsBySnapshotId: Record<string, ScanDiff | null>;
  activeId: string | null;
  onSelect: (snapshotId: string) => void;
  onDelete: (snapshotId: string) => Promise<void>;
  onExport: (snapshotId: string) => void;
  onStartScan: () => void;
  canScan: boolean;
}

export function History(props: HistoryProps) {
  const { snapshots, diffsBySnapshotId, activeId, onSelect, onDelete, onExport, onStartScan, canScan } =
    props;
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    if (!query) return snapshots;
    const q = query.toLowerCase();
    return snapshots.filter(
      (s) => s.username.toLowerCase().includes(q) || formatDateTime(s.createdAt).toLowerCase().includes(q),
    );
  }, [snapshots, query]);

  if (snapshots.length === 0) {
    return (
      <div className="cd-empty">
        <div className="cd-empty__title">No saved lists yet</div>
        <p className="cd-muted">Scan once to keep a follower snapshot on this browser.</p>
        <button
          type="button"
          className="cd-button"
          disabled={!canScan}
          onClick={onStartScan}
          title={canScan ? "CircleDrop will open your profile automatically if needed" : "Sign in to Instagram first"}
        >
          Scan followers
        </button>
      </div>
    );
  }

  return (
    <section className="cd-stack">
      <input
        className="cd-input"
        placeholder="Search snapshots"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        aria-label="Search snapshots"
      />
      <ul className="cd-list">
        {filtered.map((snapshot) => {
          const diff = diffsBySnapshotId[snapshot.id] ?? null;
          const isActive = snapshot.id === activeId;
          return (
            <li
              key={snapshot.id}
              className="cd-row"
              style={{
                gridTemplateColumns: "1fr auto",
                cursor: snapshot.status === "complete" ? "pointer" : "default",
                background: isActive ? "var(--cd-surface-3)" : undefined,
              }}
              onClick={() => {
                if (snapshot.status === "complete") onSelect(snapshot.id);
              }}
            >
              <div>
                <div className="cd-row__username">
                  {formatDateTime(snapshot.createdAt)}
                  <span style={{ color: "var(--cd-text-muted)", fontWeight: 500 }}>
                    {" "}
                    · {snapshot.status}
                  </span>
                </div>
                <div className="cd-row__sub">
                  {snapshot.followersCount} followers · {snapshot.followingCount} following
                </div>
                {diff ? <div className="cd-row__sub">{diffSummary(diff)}</div> : null}
              </div>
              <div style={{ display: "flex", gap: 4 }}>
                <button
                  type="button"
                  className="cd-icon-button"
                  aria-label="Export snapshot CSV"
                  onClick={(e) => {
                    e.stopPropagation();
                    onExport(snapshot.id);
                  }}
                >
                  <IconExport size={16} />
                </button>
                <button
                  type="button"
                  className="cd-icon-button"
                  aria-label="Delete snapshot"
                  onClick={async (e) => {
                    e.stopPropagation();
                    const ok = await confirmDestructive({
                      title: "Delete this snapshot?",
                      message: "This permanently removes the snapshot and its diff data.",
                      confirmLabel: "Delete",
                    });
                    if (ok) await onDelete(snapshot.id);
                  }}
                >
                  <IconTrash size={16} />
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
