import type { Relation } from "@domain/types";
import { IconDownload, IconScan, IconUsers } from "./icons";
import { formatDateTime, formatRelativeTime } from "@domain/labels";
import { FileCompareControl } from "./FileCompareControl";

export interface OverviewProps {
  username: string | null;
  isOwnProfile: boolean;
  lastSnapshot:
    | {
        createdAt: number;
        followersCount: number;
        followingCount: number;
        status: string;
      }
    | null;
  changesSinceLast: {
    unfollowed: number;
    newFollowers: number;
    newlyFollowing: number;
    noLongerFollowing: number;
  } | null;
  canScan: boolean;
  isScanning: boolean;
  importBusy?: boolean;
  importError?: string | null;
  pendingImportLabel?: string | null;
  pendingImportCount?: number;
  pendingImportRelation?: Relation | null;
  onScan: () => void;
  onOpenResults: () => void;
  onImportFile: (file: File, relation: Relation) => void;
  onExportFollowers?: () => void;
  onExportFollowing?: () => void;
}

export function Overview(props: OverviewProps) {
  const {
    username,
    isOwnProfile,
    lastSnapshot,
    changesSinceLast,
    canScan,
    isScanning,
    importBusy,
    importError,
    pendingImportLabel,
    pendingImportCount,
    pendingImportRelation,
    onScan,
    onOpenResults,
    onImportFile,
    onExportFollowers,
    onExportFollowing,
  } = props;

  if (!username) {
    return (
      <section className="cd-stack" aria-live="polite">
        <div className="cd-card">
          <h2 className="cd-empty__title" style={{ fontSize: "var(--cd-font-size-xl)" }}>
            Sign in to Instagram
          </h2>
          <p className="cd-muted">
            CircleDrop reads followers and following from the account you are already signed into.
            Nothing is uploaded.
          </p>
          <a
            href="https://www.instagram.com/accounts/login/"
            target="_top"
            rel="noreferrer"
            className="cd-button cd-button--block"
          >
            Open Instagram login
          </a>
        </div>
      </section>
    );
  }

  return (
    <section className="cd-stack" aria-live="polite">
      {lastSnapshot ? (
        <div className="cd-card">
          <div>
            <h2 className="cd-section-title">Saved lists</h2>
            <div style={{ fontSize: "var(--cd-font-size-lg)", fontWeight: 600, color: "var(--cd-text-strong)" }}>
              {formatRelativeTime(lastSnapshot.createdAt)}
            </div>
            <p className="cd-muted">{formatDateTime(lastSnapshot.createdAt)}</p>
          </div>
          <div className="cd-metric-grid">
            <div className="cd-metric">
              <span className="cd-metric__label">Followers</span>
              <span className="cd-metric__value">{lastSnapshot.followersCount}</span>
            </div>
            <div className="cd-metric">
              <span className="cd-metric__label">Following</span>
              <span className="cd-metric__value">{lastSnapshot.followingCount}</span>
            </div>
          </div>
          <button
            type="button"
            className="cd-button cd-button--block"
            onClick={onScan}
            disabled={!canScan || isScanning}
          >
            <IconScan size={16} />
            {isScanning ? "Scanning…" : isOwnProfile ? "Scan again" : "Open profile and scan"}
          </button>
          {onExportFollowers ? (
            <button
              type="button"
              className="cd-button cd-button--outline cd-button--block"
              onClick={onExportFollowers}
            >
              <IconDownload size={16} />
              Export followers CSV
            </button>
          ) : null}
          {onExportFollowing ? (
            <button
              type="button"
              className="cd-button cd-button--outline cd-button--block"
              onClick={onExportFollowing}
            >
              <IconDownload size={16} />
              Export following CSV
            </button>
          ) : null}
        </div>
      ) : (
        <div className="cd-card">
          <div className="cd-empty__icon" aria-hidden="true" style={{ alignSelf: "flex-start" }}>
            <IconUsers size={20} />
          </div>
          <div>
            <h2 className="cd-empty__title">Save your lists</h2>
            <p className="cd-muted">
              Scan once to store followers and following locally. The next scan shows who unfollowed
              you and who you unfollowed.
            </p>
          </div>
          <button
            type="button"
            className="cd-button cd-button--block"
            onClick={onScan}
            disabled={!canScan || isScanning}
          >
            <IconScan size={16} />
            {isScanning
              ? "Scanning…"
              : isOwnProfile
                ? "Scan followers & following"
                : "Open profile and scan"}
          </button>
        </div>
      )}

      {changesSinceLast ? (
        <div className="cd-stack">
          <button type="button" className="cd-link-row" onClick={onOpenResults}>
            <span>
              <div className="cd-row__username">Unfollowed you</div>
              <div className="cd-row__sub">Left your follower list</div>
            </span>
            <span className="cd-link-row__value">{changesSinceLast.unfollowed}</span>
          </button>
          <button type="button" className="cd-link-row" onClick={onOpenResults}>
            <span>
              <div className="cd-row__username">New followers</div>
              <div className="cd-row__sub">Added since last scan</div>
            </span>
            <span className="cd-link-row__value">{changesSinceLast.newFollowers}</span>
          </button>
          <button type="button" className="cd-link-row" onClick={onOpenResults}>
            <span>
              <div className="cd-row__username">You unfollowed</div>
              <div className="cd-row__sub">Left your following list</div>
            </span>
            <span className="cd-link-row__value">{changesSinceLast.noLongerFollowing}</span>
          </button>
          <button type="button" className="cd-link-row" onClick={onOpenResults}>
            <span>
              <div className="cd-row__username">New following</div>
              <div className="cd-row__sub">Added since last scan</div>
            </span>
            <span className="cd-link-row__value">{changesSinceLast.newlyFollowing}</span>
          </button>
        </div>
      ) : lastSnapshot ? (
        <p className="cd-muted">
          This is your baseline. Scan again later to see follower and following changes.
        </p>
      ) : null}

      {pendingImportLabel ? (
        <div className="cd-banner">
          Ready to compare {pendingImportCount ?? 0}{" "}
          {pendingImportRelation === "following" ? "following" : "followers"} from{" "}
          {pendingImportLabel}. Scan to refresh the live list, or compare against the saved snapshot
          above.
        </div>
      ) : null}

      <FileCompareControl
        relation="followers"
        onFile={onImportFile}
        disabled={!username}
        busy={importBusy}
      />
      <FileCompareControl
        relation="following"
        onFile={onImportFile}
        disabled={!username}
        busy={importBusy}
      />
      {importError ? (
        <div className="cd-banner cd-banner--danger" role="alert">
          {importError}
        </div>
      ) : (
        <p className="cd-muted">
          Use the matching export. A CircleDrop snapshot CSV only uses rows for that list.
        </p>
      )}
    </section>
  );
}
