import { useMemo, useState } from "react";
import type { ScanDiff } from "@domain/types";
import { IconExternal, IconExport, IconSearch } from "./icons";
import { profileUrlFor } from "@domain/normalize";

export interface ChangeListProps {
  diff: ScanDiff;
  initialTab?: TabKey;
  sourceLabel?: string;
  mode?: "full" | "followers" | "following";
}

export type TabKey =
  | "unfollowed"
  | "newFollowers"
  | "nonFollowers"
  | "followingChanges"
  | "newlyFollowing"
  | "noLongerFollowing";

const TAB_LABELS: Record<TabKey, string> = {
  unfollowed: "Unfollowed you",
  newFollowers: "New followers",
  nonFollowers: "Not following back",
  followingChanges: "Your following",
  newlyFollowing: "New following",
  noLongerFollowing: "You unfollowed",
};

const TAB_DESCRIPTIONS: Record<TabKey, string> = {
  unfollowed: "Left your follower list since the last scan. This is not people you follow who never followed you back.",
  newFollowers: "New accounts in your follower list.",
  nonFollowers: "Accounts you follow that do not follow you back. Snapshot only — not an unfollow event.",
  followingChanges: "Accounts you started or stopped following.",
  newlyFollowing: "Accounts you started following since the last scan or file.",
  noLongerFollowing: "Left your following list since the last scan or file.",
};

export function ChangeList({ diff, initialTab, sourceLabel, mode = "full" }: ChangeListProps) {
  const defaultTab: TabKey =
    initialTab ?? (mode === "following" ? "noLongerFollowing" : "unfollowed");
  const [tab, setTab] = useState<TabKey>(defaultTab);
  const [query, setQuery] = useState("");

  const tabs = useMemo(() => {
    if (mode === "followers") {
      return [
        { key: "unfollowed" as const, items: diff.unfollowed },
        { key: "newFollowers" as const, items: diff.newFollowers },
      ];
    }
    if (mode === "following") {
      return [
        { key: "noLongerFollowing" as const, items: diff.noLongerFollowing },
        { key: "newlyFollowing" as const, items: diff.newlyFollowing },
      ];
    }
    return [
      { key: "unfollowed" as const, items: diff.unfollowed },
      { key: "newFollowers" as const, items: diff.newFollowers },
      { key: "nonFollowers" as const, items: diff.nonFollowers },
      {
        key: "followingChanges" as const,
        items: [...diff.newlyFollowing, ...diff.noLongerFollowing],
      },
    ];
  }, [diff, mode]);

  const activeTab = tabs.some((t) => t.key === tab) ? tab : (tabs[0]?.key ?? "unfollowed");

  const activeItems = (() => {
    if (activeTab === "followingChanges") {
      return [
        ...diff.newlyFollowing.map((u) => ({ u, status: "started" as const })),
        ...diff.noLongerFollowing.map((u) => ({ u, status: "stopped" as const })),
      ];
    }
    if (activeTab === "newlyFollowing") {
      return diff.newlyFollowing.map((u) => ({ u, status: "started" as const }));
    }
    if (activeTab === "noLongerFollowing") {
      return diff.noLongerFollowing.map((u) => ({ u, status: "stopped" as const }));
    }
    const tabDef = tabs.find((t) => t.key === activeTab);
    return (tabDef?.items ?? []).map((u) => ({ u, status: "neutral" as const }));
  })();
  const visibleItems = useMemo(() => {
    const filtered = query
      ? activeItems.filter((entry) => entry.u.toLowerCase().includes(query.toLowerCase()))
      : activeItems;
    return [...filtered].sort((a, b) => a.u.localeCompare(b.u));
  }, [activeItems, query]);

  return (
    <section className="cd-stack">
      {sourceLabel ? <div className="cd-chip">{sourceLabel}</div> : null}
      <div role="tablist" className="cd-tabs" aria-label="Result categories">
        {tabs.map((t) => (
          <button
            key={t.key}
            role="tab"
            type="button"
            aria-selected={activeTab === t.key}
            className="cd-tab"
            onClick={() => setTab(t.key)}
          >
            {TAB_LABELS[t.key]}
            <span className="cd-tab__count">{t.items.length}</span>
          </button>
        ))}
      </div>
      <p className="cd-muted">{TAB_DESCRIPTIONS[activeTab]}</p>
      <div className="cd-toolbar">
        <div style={{ position: "relative", flex: 1 }}>
          <IconSearch
            size={14}
            style={{
              position: "absolute",
              left: 10,
              top: "50%",
              transform: "translateY(-50%)",
              color: "var(--cd-text-muted)",
            }}
          />
          <input
            className="cd-input"
            style={{ paddingLeft: 30 }}
            type="search"
            placeholder="Search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search results"
          />
        </div>
        <button
          type="button"
          className="cd-button cd-button--outline"
          onClick={() => exportCsv(activeTab, visibleItems)}
          aria-label="Export current view to CSV"
          style={{ height: 36, padding: "0 12px" }}
        >
          <IconExport size={14} />
          CSV
        </button>
      </div>
      {visibleItems.length === 0 ? (
        <div className="cd-empty">
          <div className="cd-empty__title">No accounts here</div>
          <p className="cd-muted">Nothing to show for this category.</p>
        </div>
      ) : (
        <ul className="cd-list">
          {visibleItems.map((entry, index) => (
            <Row key={`${entry.u}-${index}`} username={entry.u} status={entry.status} />
          ))}
        </ul>
      )}
    </section>
  );
}

function Row({
  username,
  status,
}: {
  username: string;
  status: "started" | "stopped" | "neutral";
}) {
  const statusLabel =
    status === "started" ? "Started following" : status === "stopped" ? "Stopped following" : null;
  return (
    <li className="cd-row">
      <div className="cd-row__avatar" aria-hidden="true">
        {username.charAt(0).toUpperCase()}
      </div>
      <div>
        <div className="cd-row__username">@{username}</div>
        {statusLabel ? <div className="cd-row__sub">{statusLabel}</div> : null}
      </div>
      <a
        className="cd-row__action"
        href={profileUrlFor(username)}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`Open @${username} on Instagram in a new tab`}
      >
        <IconExternal size={16} />
      </a>
    </li>
  );
}

function exportCsv(tab: TabKey, items: { u: string; status: string }[]): void {
  const categoryFor = (status: string) => {
    if (tab === "followingChanges" || tab === "newlyFollowing" || tab === "noLongerFollowing") {
      return status;
    }
    return tab;
  };
  const csv =
    ["username,category", ...items.map(({ u, status }) => `${csvField(u)},${csvField(categoryFor(status))}`)].join(
      "\r\n",
    ) + "\r\n";
  triggerDownload(csv, `circledrop_${tab}_${Date.now()}.csv`);
}

function csvField(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

function triggerDownload(content: string, filename: string): void {
  const blob = new Blob([content], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
