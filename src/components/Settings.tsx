import { useState } from "react";
import type { AppSettings, ThemeMode } from "@domain/types";
import { IconTrash } from "./icons";
import { confirmDestructive } from "./confirm";
import { clearAllSnapshots } from "@storage/snapshotRepository";
import { buildDiagnosticReport, clearDiagnosticLogs } from "@diagnostics/logger";

export interface SettingsProps {
  settings: AppSettings;
  onChange: (patch: Partial<AppSettings>) => Promise<void>;
  onReset: () => Promise<void>;
  onClose: () => void;
}

const THEME_OPTIONS: { value: ThemeMode; label: string }[] = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

const RETENTION_OPTIONS: { value: AppSettings["retentionMonths"]; label: string }[] = [
  { value: "forever", label: "Keep all" },
  { value: 1, label: "1 month" },
  { value: 3, label: "3 months" },
  { value: 6, label: "6 months" },
  { value: 12, label: "12 months" },
];

export function Settings({ settings, onChange, onReset, onClose }: SettingsProps) {
  const [busy, setBusy] = useState(false);
  const [diagnosticStatus, setDiagnosticStatus] = useState("");
  return (
    <section className="cd-stack">
      <div className="cd-stack">
        <h2 className="cd-section-title">Appearance</h2>
        <div className="cd-tabs" role="radiogroup" aria-label="Theme">
          {THEME_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              role="radio"
              className="cd-tab"
              aria-checked={settings.theme === opt.value}
              onClick={() => onChange({ theme: opt.value })}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div className="cd-stack">
        <h2 className="cd-section-title">Notifications</h2>
        <label className="cd-toggle">
          <input
            type="checkbox"
            checked={settings.notificationsEnabled}
            onChange={(e) => onChange({ notificationsEnabled: e.target.checked })}
          />
          <span>Notify after a scan finds changes</span>
        </label>
      </div>

      <div className="cd-stack">
        <h2 className="cd-section-title">Retention</h2>
        <div className="cd-tabs" role="radiogroup" aria-label="Snapshot retention">
          {RETENTION_OPTIONS.map((opt) => (
            <button
              key={String(opt.value)}
              type="button"
              role="radio"
              className="cd-tab"
              aria-checked={settings.retentionMonths === opt.value}
              onClick={() => onChange({ retentionMonths: opt.value })}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div className="cd-stack">
        <h2 className="cd-section-title">Advanced</h2>
        <label className="cd-toggle">
          <input
            type="checkbox"
            checked={settings.keepPartialSnapshots}
            onChange={(e) => onChange({ keepPartialSnapshots: e.target.checked })}
          />
          <span>Keep partial snapshots for local debugging</span>
        </label>
        <label className="cd-stack" style={{ gap: 6 }}>
          <span className="cd-section-title">Scanner transport</span>
          <select
            className="cd-input"
            value={settings.activeTransport}
            onChange={(e) =>
              onChange({
                activeTransport: e.target.value as AppSettings["activeTransport"],
              })
            }
          >
            <option value="auto">Background API (no dialog)</option>
            <option value="instagram-dom">Instagram UI only</option>
          </select>
        </label>
      </div>

      <div className="cd-divider" />

      <div className="cd-stack">
        <h2 className="cd-section-title">Diagnostics</h2>
        <p className="cd-muted">
          Copy sanitized scanner logs. They never include usernames, cookies, or follower lists.
        </p>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            className="cd-button cd-button--outline"
            onClick={async () => {
              const report = await buildDiagnosticReport();
              const copied = await copyText(report);
              setDiagnosticStatus(
                copied ? "Diagnostic report copied." : "Copy failed. Open DevTools and try again.",
              );
            }}
          >
            Copy diagnostic logs
          </button>
          <button
            type="button"
            className="cd-button cd-button--ghost"
            onClick={async () => {
              await clearDiagnosticLogs();
              setDiagnosticStatus("Diagnostic logs cleared.");
            }}
          >
            Clear logs
          </button>
        </div>
        {diagnosticStatus ? (
          <span aria-live="polite" className="cd-muted">
            {diagnosticStatus}
          </span>
        ) : null}
      </div>

      <div className="cd-divider" />

      <div className="cd-stack">
        <h2 className="cd-section-title">Local data</h2>
        <p className="cd-muted">
          Remove all snapshots, accounts, and settings from this browser. This cannot be undone.
        </p>
        <button
          type="button"
          className="cd-button cd-button--danger"
          disabled={busy}
          onClick={async () => {
            const ok = await confirmDestructive({
              title: "Clear all local data?",
              message:
                "All snapshots, history and settings will be erased from this browser. Export any CSV you want to keep first.",
              confirmLabel: "Clear all",
              danger: true,
            });
            if (!ok) return;
            setBusy(true);
            try {
              await clearAllSnapshots();
              await clearDiagnosticLogs();
              await onReset();
            } finally {
              setBusy(false);
              onClose();
            }
          }}
        >
          <IconTrash size={16} />
          {busy ? "Clearing…" : "Clear all local data"}
        </button>
      </div>
    </section>
  );
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    const copied = document.execCommand("copy");
    textarea.remove();
    return copied;
  }
}
