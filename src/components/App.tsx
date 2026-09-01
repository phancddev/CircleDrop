import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AppSettings, Relation, ScanDiff, Snapshot } from "@domain/types";
import { saveSettings, DEFAULT_SETTINGS, resetSettings } from "@storage/settingsRepository";
import {
  commitSnapshot,
  findBaselineSnapshot,
  getMembersFor,
  listSnapshots,
  deleteSnapshot,
  purgeSnapshotsOlderThan,
} from "@storage/snapshotRepository";
import { computeDiff } from "@diff/diffClient";
import { InstagramScanner } from "@scanner/instagramScanner";
import { InstagramInternalGraphqlAdapter } from "@scanner/graphqlAdapter";
import { InstagramWebApiAdapter } from "@scanner/webApiAdapter";
import { InstagramDomDialogAdapter } from "@scanner/dialogAdapter";
import {
  detectActiveAccount,
  hasActiveInstagramSession,
  resolveActiveAccount,
  assertOwnProfile,
  toAccountKey,
} from "@scanner/activeAccount";
import { createScanController } from "@scanner/scanState";
import type { ScanProgressEvent } from "@scanner/instagramScanner";
import { describeError } from "@scanner/scannerErrors";
import { sendBridge } from "@bridge/extensionMessages";
import { profileUrlFor } from "@domain/normalize";

import { LauncherButton } from "./LauncherButton";
import { PanelShell, type PanelScreen } from "./PanelShell";
import { Overview } from "./Overview";
import { ScanProgress } from "./ScanProgress";
import { ChangeList } from "./ChangeList";
import { History } from "./History";
import { Settings } from "./Settings";
import { EmptyState } from "./EmptyState";
import { FileCompareControl } from "./FileCompareControl";
import { buildFollowersCsv, buildFollowingCsv, buildSnapshotCsv } from "@storage/csvExport";
import { FollowerImportError, parseFollowerImportFile } from "@storage/followerImport";
import { formatDateTime } from "@domain/labels";
import { IconAlert } from "./icons";
import { diagnosticLog } from "@diagnostics/logger";

type Screen = PanelScreen;
const PENDING_SCAN_KEY = "circledrop_pending_scan_v1";
const PENDING_IMPORT_KEY = "circledrop_pending_import_v1";

interface PendingImport {
  label: string;
  usernames: string[];
  importedAt: number;
  relation: Relation;
}

interface DiffSource {
  kind: "snapshot" | "file";
  label: string;
  relation?: Relation;
}

export interface AppProps {
  initialSettings?: AppSettings;
}

export function App({ initialSettings = DEFAULT_SETTINGS }: AppProps) {
  const [settings, setSettings] = useState<AppSettings>(initialSettings);
  const [open, setOpen] = useState(false);
  const [screen, setScreen] = useState<Screen>("overview");
  const [snapshots, setSnapshots] = useState<Snapshot[]>([]);
  const [selectedSnapshotId, setSelectedSnapshotId] = useState<string | null>(null);
  const [diff, setDiff] = useState<ScanDiff | null>(null);
  const [diffs, setDiffs] = useState<Record<string, ScanDiff | null>>({});
  const [diffSource, setDiffSource] = useState<DiffSource | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [progressEvents, setProgressEvents] = useState<ScanProgressEvent[]>([]);
  const [phase, setPhase] = useState<"followers" | "following" | "comparing" | "idle">("idle");
  const [error, setError] = useState<{ title: string; detail: string; retryable: boolean } | null>(
    null,
  );
  const [followersCount, setFollowersCount] = useState(0);
  const [followingCount, setFollowingCount] = useState(0);
  const [scanStartedAt, setScanStartedAt] = useState<number | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [pendingImport, setPendingImport] = useState<PendingImport | null>(() => loadPendingImport());
  const [importBusy, setImportBusy] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);

  const scannerRef = useRef<InstagramScanner | null>(null);
  const scanControllerRef = useRef<ReturnType<typeof createScanController> | null>(null);

  const [account, setAccount] = useState(() => detectActiveAccount() ?? null);
  const [, setPagePath] = useState(() => location.pathname);

  useEffect(() => {
    let lastSignature = accountSignature(detectActiveAccount());
    let resolveInFlight = false;
    let lastResolveAttempt = 0;
    const refreshAccount = () => {
      setPagePath((current) => (current === location.pathname ? current : location.pathname));
      const next = detectActiveAccount();
      const signature = accountSignature(next);
      const hasSession = hasActiveInstagramSession();
      if (next && signature !== lastSignature) {
        lastSignature = signature;
        setAccount(next);
      }
      if (!next && !hasSession && lastSignature !== "") {
        lastSignature = "";
        setAccount(null);
      }
      const now = Date.now();
      if (
        !next &&
        hasSession &&
        lastSignature === "" &&
        !resolveInFlight &&
        now - lastResolveAttempt >= 10_000
      ) {
        resolveInFlight = true;
        lastResolveAttempt = now;
        void resolveActiveAccount()
          .then((resolved) => {
            if (!resolved) return;
            lastSignature = accountSignature(resolved);
            setAccount(resolved);
            diagnosticLog("info", "account.resolved", {
              source: "same-origin-session",
              hasNumericIdentity: Boolean(resolved.userId || resolved.dsUserId),
            });
          })
          .finally(() => {
            resolveInFlight = false;
          });
      }
    };
    const observer = new MutationObserver(refreshAccount);
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["href", "aria-label"],
    });
    const interval = window.setInterval(refreshAccount, 1000);
    window.addEventListener("popstate", refreshAccount);
    window.addEventListener("hashchange", refreshAccount);
    refreshAccount();
    return () => {
      observer.disconnect();
      window.clearInterval(interval);
      window.removeEventListener("popstate", refreshAccount);
      window.removeEventListener("hashchange", refreshAccount);
    };
  }, []);
  const isOwnProfile = (() => {
    if (!account) return false;
    try {
      assertOwnProfile(account);
      return true;
    } catch {
      return false;
    }
  })();

  const currentSnapshot = useMemo(() => {
    const complete = snapshots.filter((s) => s.status === "complete");
    return complete[0] ?? null;
  }, [snapshots]);

  const refreshSnapshots = useCallback(async () => {
    const list = await listSnapshots(account ? toAccountKey(account).key : undefined);
    setSnapshots(list);
  }, [account]);

  useEffect(() => {
    void refreshSnapshots();
  }, [refreshSnapshots]);

  useEffect(() => {
    document.getElementById("circledrop-root")?.setAttribute("data-theme", settings.theme);
  }, [settings.theme]);

  useEffect(() => {
    void (async () => {
      try {
        const res = await sendBridge({ kind: "settings:get" });
        if (res && "settings" in res && res.ok) {
          setSettings(res.settings);
        }
      } catch {
        /* offline / no service worker yet */
      }
    })();
  }, []);

  const applyFollowerDiff = useCallback(
    async (args: {
      source: DiffSource;
      baselineId: string;
      baselineCreatedAt: number;
      current: Snapshot;
      baselineFollowers: string[];
      baselineFollowing: string[];
      currentFollowers: string[];
      currentFollowing: string[];
      notify: boolean;
    }) => {
      const nextDiff = await computeDiff({
        baselineId: args.baselineId,
        baselineCreatedAt: args.baselineCreatedAt,
        currentId: args.current.id,
        currentCreatedAt: args.current.createdAt,
        baselineFollowers: args.baselineFollowers,
        baselineFollowing: args.baselineFollowing,
        currentFollowers: args.currentFollowers,
        currentFollowing: args.currentFollowing,
      });
      setDiff(nextDiff);
      setDiffSource(args.source);
      setDiffs((prev) => ({ ...prev, [args.current.id]: nextDiff }));
      setSelectedSnapshotId(args.current.id);
      if (
        args.notify &&
        nextDiff.unfollowed.length +
          nextDiff.newFollowers.length +
          nextDiff.newlyFollowing.length +
          nextDiff.noLongerFollowing.length >
          0
      ) {
        setUnreadCount((prev) => prev + 1);
        try {
          await sendBridge({
            kind: "notify:scan-complete",
            diff: nextDiff,
            username: account?.username ?? "",
          });
        } catch {
          /* ignore notification failures */
        }
      }
      return nextDiff;
    },
    [account],
  );

  const startScan = useCallback(async () => {
    if (!account) {
      setError({
        title: "Cannot start scan",
        detail: "Sign in to Instagram first.",
        retryable: false,
      });
      return;
    }
    try {
      assertOwnProfile(account);
    } catch {
      try {
        sessionStorage.setItem(PENDING_SCAN_KEY, account.username);
      } catch {
        // Navigation still works if sessionStorage is unavailable.
      }
      diagnosticLog("info", "scan.redirect_to_own_profile", {
        source: "user-action",
      });
      window.location.assign(profileUrlFor(account.username));
      return;
    }
    if (isScanning) return;
    setError(null);
    setProgressEvents([]);
    setFollowersCount(0);
    setFollowingCount(0);
    setPhase("followers");
    setScanStartedAt(Date.now());
    setIsScanning(true);

    const controller = createScanController();
    scanControllerRef.current = controller;

    const graphql = new InstagramInternalGraphqlAdapter();
    const webApi = new InstagramWebApiAdapter();
    const scanner = new InstagramScanner({
      account,
      signal: controller.controller.signal,
      router: {
        webApi,
        graphql,
        preferGraphql: settings.activeTransport === "auto",
        allowDomFallback: settings.activeTransport === "instagram-dom",
        domFactory: (relation) => new InstagramDomDialogAdapter(relation),
        onProgress: (state) => {
          if (state.relation === "followers") {
            setFollowersCount(state.count);
          } else {
            setFollowingCount(state.count);
          }
        },
        onFallback: () => {
          setProgressEvents((prev) => [
            ...prev,
            {
              phase: "fallback",
              message: "Switching to Instagram UI scan…",
            },
          ]);
        },
      },
      onProgress: (event) => {
        setProgressEvents((prev) => [...prev, event]);
        if (event.phase === "relation-start" && event.relation) {
          setPhase(event.relation);
        } else if (event.phase === "relation-end" && event.relation === "followers") {
          setPhase("following");
        } else if (event.phase === "relation-end" && event.relation === "following") {
          setPhase("comparing");
        }
      },
    });
    scannerRef.current = scanner;

    try {
      const result = await scanner.run();
      if (!result.isComplete) {
        if (settings.keepPartialSnapshots) {
          await commitSnapshot({
            account: toAccountKey(account),
            followers: result.followers,
            following: result.following,
            status: "partial",
            scannerVersion: "0.1.0",
            failureReason: result.warnings.join(" ") || "Relations exceeded freshness window.",
          });
          await refreshSnapshots();
        }
        setError({
          title: "Scan incomplete",
          detail:
            result.warnings.join(" ") ||
            "Instagram returned a partial result. Try again later without closing the tab.",
          retryable: true,
        });
        return;
      }
      const accountKey = toAccountKey(account).key;
      const snapshot = await commitSnapshot({
        account: toAccountKey(account),
        followers: result.followers,
        following: result.following,
        status: "complete",
        scannerVersion: "0.1.0",
      });

      const baseline = await findBaselineSnapshot(accountKey, snapshot.id);
      const currentFollowers = result.followers.members.map((m) => m.username);
      const currentFollowing = result.following.members.map((m) => m.username);
      let nextDiff: ScanDiff | null = null;
      if (baseline) {
        const [baselineFollowers, baselineFollowing] = await Promise.all([
          getMembersFor(baseline.id, "followers"),
          getMembersFor(baseline.id, "following"),
        ]);
        nextDiff = await applyFollowerDiff({
          source: {
            kind: "snapshot",
            label: `Compared with saved list from ${formatDateTime(baseline.createdAt)}`,
          },
          baselineId: baseline.id,
          baselineCreatedAt: baseline.createdAt,
          current: snapshot,
          baselineFollowers: baselineFollowers.map((m) => m.username),
          baselineFollowing: baselineFollowing.map((m) => m.username),
          currentFollowers,
          currentFollowing,
          notify: true,
        });
      } else if (pendingImport) {
        const followingCompare = pendingImport.relation === "following";
        nextDiff = await applyFollowerDiff({
          source: {
            kind: "file",
            label: `Compared with ${pendingImport.label}`,
            relation: pendingImport.relation,
          },
          baselineId: `imported:${pendingImport.label}`,
          baselineCreatedAt: pendingImport.importedAt,
          current: snapshot,
          baselineFollowers: followingCompare ? [] : pendingImport.usernames,
          baselineFollowing: followingCompare ? pendingImport.usernames : [],
          currentFollowers: followingCompare ? [] : currentFollowers,
          currentFollowing: followingCompare ? currentFollowing : [],
          notify: true,
        });
      } else {
        setSelectedSnapshotId(snapshot.id);
        setDiff(null);
        setDiffSource(null);
      }
      setScreen(nextDiff ? "results" : "overview");
      await refreshSnapshots();
      if (settings.retentionMonths !== "forever") {
        const cutoff = Date.now() - settings.retentionMonths * 30 * 86_400_000;
        await purgeSnapshotsOlderThan(cutoff);
        await refreshSnapshots();
      }
    } catch (err) {
      diagnosticLog("error", "scan.failed", {
        errorCode: err instanceof Error && "code" in err ? String(err.code) : "unknown",
        message: err instanceof Error ? err.message : String(err),
      });
      setError(describeError(err));
    } finally {
      setIsScanning(false);
      setPhase("idle");
      scanControllerRef.current = null;
      scannerRef.current = null;
    }
  }, [account, applyFollowerDiff, isScanning, pendingImport, refreshSnapshots, settings]);

  useEffect(() => {
    if (!account || !isOwnProfile || isScanning) return;
    let pendingUsername: string | null = null;
    try {
      pendingUsername = sessionStorage.getItem(PENDING_SCAN_KEY);
      if (pendingUsername === account.username) {
        sessionStorage.removeItem(PENDING_SCAN_KEY);
      }
    } catch {
      return;
    }
    if (pendingUsername === account.username) {
      void startScan();
    }
  }, [account, isOwnProfile, isScanning, startScan]);

  const cancelScan = useCallback(() => {
    scanControllerRef.current?.cancel();
    scannerRef.current?.cancel();
    setIsScanning(false);
    setPhase("idle");
  }, []);

  const dismissError = useCallback(() => setError(null), []);

  const handleSettingsChange = useCallback(
    async (patch: Partial<AppSettings>) => {
      const next = await saveSettings(patch);
      setSettings(next);
      if (next.retentionMonths !== "forever") {
        await purgeSnapshotsOlderThan(Date.now() - next.retentionMonths * 30 * 86_400_000);
        await refreshSnapshots();
      }
      try {
        await sendBridge({ kind: "settings:set", patch });
      } catch {
        /* offline */
      }
    },
    [refreshSnapshots],
  );

  const resetAll = useCallback(async () => {
    await resetSettings();
    setSettings(DEFAULT_SETTINGS);
    setPendingImport(null);
    savePendingImport(null);
  }, []);

  const handleSelectSnapshot = useCallback(
    async (snapshotId: string) => {
      const snap = snapshots.find((s) => s.id === snapshotId);
      if (!snap) return;
      setSelectedSnapshotId(snapshotId);
      let existing = diffs[snapshotId];
      if (existing === undefined) {
        const baseline = await findBaselineSnapshot(snap.accountKey, snapshotId);
        if (!baseline) {
          existing = null;
        } else {
          const [bf, bg, cf, cg] = await Promise.all([
            getMembersFor(baseline.id, "followers"),
            getMembersFor(baseline.id, "following"),
            getMembersFor(snap.id, "followers"),
            getMembersFor(snap.id, "following"),
          ]);
          existing = await computeDiff({
            baselineId: baseline.id,
            baselineCreatedAt: baseline.createdAt,
            currentId: snap.id,
            currentCreatedAt: snap.createdAt,
            baselineFollowers: bf.map((m) => m.username),
            baselineFollowing: bg.map((m) => m.username),
            currentFollowers: cf.map((m) => m.username),
            currentFollowing: cg.map((m) => m.username),
          });
        }
        setDiffs((prev) => ({ ...prev, [snapshotId]: existing }));
      }
      setDiff(existing);
      setDiffSource(
        existing
          ? { kind: "snapshot", label: "Compared with the previous complete scan" }
          : null,
      );
      setScreen("results");
    },
    [diffs, snapshots],
  );

  const handleExportSnapshot = useCallback(
    async (snapshotId: string) => {
      const [followers, following] = await Promise.all([
        getMembersFor(snapshotId, "followers"),
        getMembersFor(snapshotId, "following"),
      ]);
      const csv = buildSnapshotCsv([...followers, ...following]);
      const snap = snapshots.find((s) => s.id === snapshotId);
      const date = snap ? formatDateTime(snap.createdAt).replace(/[: ]/g, "-") : String(Date.now());
      downloadCsv(csv, `circledrop_${snap?.username ?? "snapshot"}_${date}.csv`);
    },
    [snapshots],
  );

  const handleExportFollowers = useCallback(async () => {
    if (!currentSnapshot) return;
    const followers = await getMembersFor(currentSnapshot.id, "followers");
    const csv = buildFollowersCsv(followers);
    const date = formatDateTime(currentSnapshot.createdAt).replace(/[: ]/g, "-");
    downloadCsv(csv, `circledrop_followers_${currentSnapshot.username}_${date}.csv`);
  }, [currentSnapshot]);

  const handleExportFollowing = useCallback(async () => {
    if (!currentSnapshot) return;
    const following = await getMembersFor(currentSnapshot.id, "following");
    const csv = buildFollowingCsv(following);
    const date = formatDateTime(currentSnapshot.createdAt).replace(/[: ]/g, "-");
    downloadCsv(csv, `circledrop_following_${currentSnapshot.username}_${date}.csv`);
  }, [currentSnapshot]);

  const handleImportFile = useCallback(
    async (file: File, relation: Relation = "followers") => {
      setImportError(null);
      setImportBusy(true);
      try {
        const parsed = await parseFollowerImportFile(file, relation);
        const nextImport: PendingImport = {
          label: parsed.label,
          usernames: parsed.usernames,
          importedAt: Date.now(),
          relation,
        };
        setPendingImport(nextImport);
        savePendingImport(nextImport);
        if (!currentSnapshot) {
          setScreen("overview");
          return;
        }
        const currentMembers = await getMembersFor(currentSnapshot.id, relation);
        const usernames = currentMembers.map((m) => m.username);
        const followingCompare = relation === "following";
        await applyFollowerDiff({
          source: { kind: "file", label: `Compared with ${parsed.label}`, relation },
          baselineId: `imported:${parsed.label}`,
          baselineCreatedAt: nextImport.importedAt,
          current: currentSnapshot,
          baselineFollowers: followingCompare ? [] : parsed.usernames,
          baselineFollowing: followingCompare ? parsed.usernames : [],
          currentFollowers: followingCompare ? [] : usernames,
          currentFollowing: followingCompare ? usernames : [],
          notify: false,
        });
        setScreen("results");
      } catch (err) {
        setImportError(
          err instanceof FollowerImportError
            ? err.message
            : "Could not read that file. Use CSV or .xlsx.",
        );
      } finally {
        setImportBusy(false);
      }
    },
    [applyFollowerDiff, currentSnapshot],
  );

  const handleDeleteSnapshot = useCallback(
    async (snapshotId: string) => {
      await deleteSnapshot(snapshotId);
      if (selectedSnapshotId === snapshotId) {
        setSelectedSnapshotId(null);
        setDiff(null);
        setDiffSource(null);
      }
      await refreshSnapshots();
    },
    [refreshSnapshots, selectedSnapshotId],
  );

  const canScan = Boolean(account);
  const lastComplete = currentSnapshot;
  const changesSinceLast =
    lastComplete &&
    diff &&
    diffSource?.kind === "snapshot" &&
    diff.currentSnapshotId === lastComplete.id
      ? {
          unfollowed: diff.unfollowed.length,
          newFollowers: diff.newFollowers.length,
          newlyFollowing: diff.newlyFollowing.length,
          noLongerFollowing: diff.noLongerFollowing.length,
        }
      : null;

  return (
    <>
      <LauncherButton
        isOpen={open}
        unreadCount={unreadCount}
        onToggle={(next) => {
          setOpen(next);
          if (next) {
            setUnreadCount(0);
            void sendBridge({ kind: "badge:clear" }).catch(() => {});
          }
        }}
      />
      <PanelShell
        isOpen={open}
        screen={screen}
        username={account?.username ?? null}
        unfollowedCount={diff?.unfollowed.length ?? 0}
        onClose={() => setOpen(false)}
        onOpenSettings={() =>
          setScreen((current) => (current === "settings" ? "overview" : "settings"))
        }
        onNavigate={(next) => setScreen(next)}
        footer={<span>Local-only · No password stored</span>}
      >
        {error ? (
          <div style={{ marginBottom: 12 }}>
            <ScanProgress
              isScanning={false}
              events={progressEvents}
              phase="idle"
              followersCount={followersCount}
              followingCount={followingCount}
              error={error}
              startedAt={scanStartedAt}
              onCancel={cancelScan}
              onRetry={() => {
                dismissError();
                void startScan();
              }}
              onDismissError={dismissError}
            />
          </div>
        ) : isScanning ? (
          <div style={{ marginBottom: 12 }}>
            <ScanProgress
              isScanning
              events={progressEvents}
              phase={phase}
              followersCount={followersCount}
              followingCount={followingCount}
              error={null}
              startedAt={scanStartedAt}
              onCancel={cancelScan}
              onRetry={() => {
                /* unused while scanning */
              }}
              onDismissError={dismissError}
            />
          </div>
        ) : null}

        {screen === "overview" ? (
          <Overview
            username={account?.username ?? null}
            isOwnProfile={isOwnProfile}
            lastSnapshot={
              lastComplete
                ? {
                    createdAt: lastComplete.createdAt,
                    followersCount: lastComplete.followersCount,
                    followingCount: lastComplete.followingCount,
                    status: lastComplete.status,
                  }
                : null
            }
            changesSinceLast={changesSinceLast}
            canScan={canScan}
            isScanning={isScanning}
            importBusy={importBusy}
            importError={importError}
            pendingImportLabel={pendingImport && !lastComplete ? pendingImport.label : null}
            pendingImportCount={pendingImport && !lastComplete ? pendingImport.usernames.length : 0}
            pendingImportRelation={pendingImport && !lastComplete ? pendingImport.relation : null}
            onScan={startScan}
            onOpenResults={() => setScreen("results")}
            onImportFile={(file, relation) => {
              void handleImportFile(file, relation);
            }}
            onExportFollowers={lastComplete ? handleExportFollowers : undefined}
            onExportFollowing={lastComplete ? handleExportFollowing : undefined}
          />
        ) : null}

        {screen === "results" ? (
          diff && selectedSnapshotId ? (
            <ChangeList
              diff={diff}
              sourceLabel={diffSource?.label}
              mode={
                diffSource?.kind === "file"
                  ? (diffSource.relation === "following" ? "following" : "followers")
                  : "full"
              }
            />
          ) : (
            <EmptyState
              icon={<IconAlert size={20} />}
              title="No comparison yet"
              description="Scan twice to use the saved lists, or upload an older CSV/Excel to compare now."
              action={
                <div className="cd-stack" style={{ width: "100%" }}>
                  <button
                    type="button"
                    className="cd-button cd-button--block"
                    onClick={() => {
                      setScreen("overview");
                      void startScan();
                    }}
                    disabled={!canScan || isScanning}
                  >
                    Scan followers & following
                  </button>
                  <FileCompareControl
                    relation="followers"
                    onFile={(file, relation) => {
                      void handleImportFile(file, relation);
                    }}
                    disabled={!account}
                    busy={importBusy}
                  />
                  <FileCompareControl
                    relation="following"
                    onFile={(file, relation) => {
                      void handleImportFile(file, relation);
                    }}
                    disabled={!account}
                    busy={importBusy}
                  />
                  {importError ? (
                    <div className="cd-banner cd-banner--danger" role="alert">
                      {importError}
                    </div>
                  ) : null}
                </div>
              }
            />
          )
        ) : null}

        {screen === "history" ? (
          <History
            snapshots={snapshots}
            diffsBySnapshotId={diffs}
            activeId={selectedSnapshotId}
            onSelect={(id) => {
              void handleSelectSnapshot(id);
            }}
            onDelete={handleDeleteSnapshot}
            onExport={(id) => {
              void handleExportSnapshot(id);
            }}
            onStartScan={() => {
              setScreen("overview");
              void startScan();
            }}
            canScan={canScan && !isScanning}
          />
        ) : null}

        {screen === "settings" ? (
          <Settings
            settings={settings}
            onChange={handleSettingsChange}
            onReset={resetAll}
            onClose={() => setScreen("overview")}
          />
        ) : null}
      </PanelShell>
    </>
  );
}

export { profileUrlFor };

function accountSignature(account: ReturnType<typeof detectActiveAccount>): string {
  if (!account) return "";
  return `${account.username}:${account.userId ?? ""}:${account.dsUserId ?? ""}`;
}

function downloadCsv(csv: string, filename: string): void {
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

function loadPendingImport(): PendingImport | null {
  try {
    const raw = sessionStorage.getItem(PENDING_IMPORT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PendingImport;
    if (!parsed?.label || !Array.isArray(parsed.usernames)) return null;
    return {
      ...parsed,
      relation: parsed.relation === "following" ? "following" : "followers",
    };
  } catch {
    return null;
  }
}

function savePendingImport(value: PendingImport | null): void {
  try {
    if (!value) sessionStorage.removeItem(PENDING_IMPORT_KEY);
    else sessionStorage.setItem(PENDING_IMPORT_KEY, JSON.stringify(value));
  } catch {
    /* ignore quota / private mode */
  }
}
