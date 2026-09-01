import type { ScanProgressEvent } from "@scanner/instagramScanner";
import { transportLabel } from "@domain/labels";
import { IconAlert } from "./icons";

export interface ScanProgressProps {
  isScanning: boolean;
  events: ScanProgressEvent[];
  phase: "followers" | "following" | "comparing" | "idle";
  followersCount: number;
  followingCount: number;
  error: { title: string; detail: string; retryable: boolean } | null;
  startedAt: number | null;
  onCancel: () => void;
  onRetry: () => void;
  onDismissError: () => void;
}

export function ScanProgress(props: ScanProgressProps) {
  const {
    isScanning,
    events,
    phase,
    followersCount,
    followingCount,
    error,
    startedAt,
    onCancel,
    onRetry,
    onDismissError,
  } = props;

  if (error) {
    return (
      <section className="cd-banner cd-banner--danger" aria-live="assertive">
        <strong style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
          <IconAlert size={16} />
          {error.title}
        </strong>
        <span style={{ fontSize: "var(--cd-font-size-sm)" }}>{error.detail}</span>
        <div style={{ display: "flex", gap: 8, marginTop: 6 }}>
          {error.retryable ? (
            <button type="button" className="cd-button" onClick={onRetry}>
              Retry
            </button>
          ) : null}
          <button type="button" className="cd-button cd-button--outline" onClick={onDismissError}>
            Dismiss
          </button>
        </div>
      </section>
    );
  }

  if (!isScanning) return null;
  const elapsedMs = startedAt ? Date.now() - startedAt : 0;
  const fallbackMessage = events.find((e) => e.phase === "fallback")?.message;
  const retryMessage = events
    .slice()
    .reverse()
    .find((e) => e.phase === "retry")?.message;
  const currentTransport = events
    .slice()
    .reverse()
    .find((e) => e.phase === "relation-progress" || e.phase === "relation-end" || e.phase === "retry")
    ?.transport;
  const title =
    phase === "following"
      ? "Scanning following…"
      : phase === "comparing"
        ? "Comparing…"
        : "Scanning followers…";

  return (
    <section className="cd-card cd-progress" aria-live="polite">
      <div className="cd-progress__row">
        <strong style={{ color: "var(--cd-text-strong)" }}>{title}</strong>
        <span>
          {phase === "followers"
            ? `Followers · ${followersCount}`
            : phase === "following"
              ? `Following · ${followingCount}`
              : "Comparing…"}
        </span>
      </div>
      <div className="cd-progress__track" role="progressbar" aria-valuemin={0} aria-valuemax={100}>
        <div className="cd-progress__bar" />
      </div>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          fontSize: "var(--cd-font-size-sm)",
          color: "var(--cd-text-muted)",
        }}
      >
        <span>{currentTransport ? `via ${transportLabel(currentTransport)}` : "Preparing"}</span>
        <span>{formatElapsed(elapsedMs)}</span>
      </div>
      {retryMessage ? <div className="cd-banner cd-banner--warn">{retryMessage}</div> : null}
      {fallbackMessage ? <div className="cd-banner cd-banner--warn">{fallbackMessage}</div> : null}
      <button type="button" className="cd-button cd-button--outline" onClick={onCancel}>
        Cancel
      </button>
    </section>
  );
}

function formatElapsed(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  const rem = seconds % 60;
  return `${minutes}m ${rem}s`;
}
