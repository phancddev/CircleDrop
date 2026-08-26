import { useEffect, useRef } from "react";
import { IconClose, IconDrop, IconHistory, IconScan, IconSettings, IconUser } from "./icons";

export type PanelScreen = "overview" | "results" | "history" | "settings";

export interface PanelShellProps {
  username: string | null;
  isOpen: boolean;
  screen: PanelScreen;
  unfollowedCount: number;
  onClose: () => void;
  onOpenSettings: () => void;
  onNavigate: (screen: Exclude<PanelScreen, "settings">) => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

export function PanelShell({
  username,
  isOpen,
  screen,
  unfollowedCount,
  onClose,
  onOpenSettings,
  onNavigate,
  children,
  footer,
}: PanelShellProps) {
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose();
      }
    };
    document.addEventListener("keydown", handleKey, true);
    dialogRef.current?.focus();
    return () => document.removeEventListener("keydown", handleKey, true);
  }, [isOpen, onClose]);

  if (!isOpen) return null;
  return (
    <div
      ref={dialogRef}
      className="cd-panel"
      role="dialog"
      aria-modal="false"
      aria-labelledby="circledrop-panel-title"
      tabIndex={-1}
    >
      <header className="cd-panel__header">
        <div className="cd-panel__brand">
          <span className="cd-panel__logo" aria-hidden="true">
            <IconDrop size={16} />
          </span>
          <div>
            <div id="circledrop-panel-title" className="cd-panel__title">
              CircleDrop
            </div>
            <div className="cd-panel__account">{username ? `@${username}` : "Not signed in"}</div>
          </div>
        </div>
        <div className="cd-panel__header-actions">
          <button
            type="button"
            className="cd-icon-button"
            aria-label="Open settings"
            aria-pressed={screen === "settings"}
            onClick={onOpenSettings}
          >
            <IconSettings size={18} />
          </button>
          <button type="button" className="cd-icon-button" aria-label="Close panel" onClick={onClose}>
            <IconClose size={18} />
          </button>
        </div>
      </header>
      <nav className="cd-nav" aria-label="CircleDrop">
        <button
          type="button"
          className="cd-nav__item"
          aria-current={screen === "overview" ? "page" : undefined}
          onClick={() => onNavigate("overview")}
        >
          <IconScan size={14} />
          Scan
        </button>
        <button
          type="button"
          className="cd-nav__item"
          aria-current={screen === "results" ? "page" : undefined}
          onClick={() => onNavigate("results")}
        >
          <IconUser size={14} />
          Unfollowed
          {unfollowedCount > 0 ? <span className="cd-nav__badge">{unfollowedCount}</span> : null}
        </button>
        <button
          type="button"
          className="cd-nav__item"
          aria-current={screen === "history" ? "page" : undefined}
          onClick={() => onNavigate("history")}
        >
          <IconHistory size={14} />
          History
        </button>
      </nav>
      <main className="cd-panel__body">{children}</main>
      <footer className="cd-panel__footer">
        {footer ?? <span>Saved on this browser only</span>}
      </footer>
    </div>
  );
}
