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
  onScan: () => void;
  onOpenResults: () => void;
  onImportFile: (file: File) => void;
  onExportFollowers?: () => void;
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
    onScan,
    onOpenResults,
    onImportFile,
    onExportFollowers,
  } = props;

  if (!username) {
    return (
      <section className="cd-stack" aria-live="polite">
        <div className="cd-card">
          <h2 className="cd-empty__title" style={{ fontSize: "var(--cd-font-size-xl)" }}>
            Sign in to Instagram
          </h2>
          <p className="cd-muted">
            CircleDrop reads followers from the account you are already signed into. Nothing is
            uploaded.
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
            <h2 className="cd-section-title">Saved follower list</h2>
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
        </div>
      ) : (
        <div className="cd-card">
          <div className="cd-empty__icon" aria-hidden="true" style={{ alignSelf: "flex-start" }}>
            <IconUsers size={20} />
          </div>
          <div>
            <h2 className="cd-empty__title">Save your follower list</h2>
            <p className="cd-muted">
              Scan once to store followers locally. The next scan shows who unfollowed.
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
                ? "Scan followers"
                : "Open profile and scan"}
          </button>
        </div>
      )}

      {changesSinceLast ? (
        <div className="cd-stack">
          <button type="button" className="cd-link-row" onClick={onOpenResults}>
            <span>
              <div className="cd-row__username">Unfollowed you</div>
              <div className="cd-row__sub">Since the last saved scan</div>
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
        </div>
      ) : lastSnapshot ? (
        <p className="cd-muted">
          This is your baseline. Scan again later to see who unfollowed.
        </p>
      ) : null}

      {pendingImportLabel ? (
        <div className="cd-banner">
          Ready to compare {pendingImportCount ?? 0} accounts from {pendingImportLabel}. Scan to
          refresh the live list, or compare against the saved snapshot above.
        </div>
      ) : null}

      <FileCompareControl onFile={onImportFile} disabled={!username} busy={importBusy} />
      {importError ? (
        <div className="cd-banner cd-banner--danger" role="alert">
          {importError}
        </div>
      ) : (
        <p className="cd-muted">CSV or Excel from a previous export also works if you have no cache yet.</p>
      )}
    </section>
  );
}
