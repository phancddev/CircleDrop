/**
 * CircleDrop MV3 service worker.
 *
 * Responsibilities:
 *  - Notifications after a scan completes with changes
 *  - Action badge updates ("!" when changes are unread)
 *  - Settings mirror via chrome.storage.local
 *
 * The service worker does NOT scan Instagram. Scanning happens in the
 * content script when the user explicitly presses "Scan now".
 */

import { defineBackground } from "wxt/sandbox";
import type { AppSettings, ScanDiff } from "../src/domain/types";
import {
  sendBridge,
  type BridgeRequest,
  type BridgeResponse,
} from "../src/bridge/extensionMessages";

const BADGE_UNREAD_COLOR = "#5b5bd6";

async function handleSettingsGet(): Promise<BridgeResponse> {
  const stored = (await chrome.storage.local.get("circledrop_settings")) as {
    circledrop_settings?: AppSettings;
  };
  const settings: AppSettings = stored.circledrop_settings ?? {
    theme: "system",
    notificationsEnabled: true,
    retentionMonths: "forever",
    keepPartialSnapshots: false,
    activeTransport: "auto",
  };
  return { ok: true, kind: "settings:get", settings };
}

async function handleSettingsSet(patch: Partial<AppSettings>): Promise<BridgeResponse> {
  const current = await handleSettingsGet();
  const next: AppSettings = { ...(current as Extract<BridgeResponse, { ok: true; kind: "settings:get" }>).settings, ...patch };
  await chrome.storage.local.set({ circledrop_settings: next });
  return { ok: true, kind: "settings:set", settings: next };
}

async function handleNotify(args: { diff: ScanDiff; username: string }): Promise<BridgeResponse> {
  const { diff, username } = args;
  const settings = (await handleSettingsGet()) as Extract<
    BridgeResponse,
    { ok: true; kind: "settings:get" }
  >;
  if (!settings.settings.notificationsEnabled) {
    return { ok: true, kind: "notify:scan-complete" };
  }

  const hasChanges =
    diff.unfollowed.length +
      diff.newFollowers.length +
      diff.newlyFollowing.length +
      diff.noLongerFollowing.length >
    0;
  if (!hasChanges) {
    return { ok: true, kind: "notify:scan-complete" };
  }

  const parts: string[] = [];
  if (diff.unfollowed.length) parts.push(`${diff.unfollowed.length} no longer in your follower list`);
  if (diff.newFollowers.length) parts.push(`${diff.newFollowers.length} new followers`);
  if (diff.newlyFollowing.length) parts.push(`${diff.newlyFollowing.length} new following`);

  const since = new Date(diff.baselineCreatedAt);
  const sinceLabel = since.toLocaleString();
  const message = `${parts.join(", ")} since ${sinceLabel} (@${username}).`;

  try {
    await chrome.notifications.create({
      type: "basic",
      iconUrl: chrome.runtime.getURL("icons/icon-128.png"),
      title: "CircleDrop scan complete",
      message,
      priority: 1,
    });
    await setBadge("!");
    return { ok: true, kind: "notify:scan-complete" };
  } catch (err) {
    return {
      ok: false,
      kind: "notify:scan-complete",
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

async function handleBadgeSet(text: string, color?: string): Promise<BridgeResponse> {
  try {
    await chrome.action.setBadgeText({ text });
    await chrome.action.setBadgeBackgroundColor({
      color: color ?? BADGE_UNREAD_COLOR,
    });
    return { ok: true, kind: "badge:set" };
  } catch (err) {
    return { ok: false, kind: "badge:set", error: err instanceof Error ? err.message : String(err) };
  }
}

async function handleBadgeClear(): Promise<BridgeResponse> {
  try {
    await chrome.action.setBadgeText({ text: "" });
    return { ok: true, kind: "badge:clear" };
  } catch (err) {
    return {
      ok: false,
      kind: "badge:clear",
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

async function setBadge(text: string): Promise<void> {
  try {
    await chrome.action.setBadgeText({ text });
    await chrome.action.setBadgeBackgroundColor({ color: BADGE_UNREAD_COLOR });
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn("[CircleDrop] badge update failed:", err);
  }
}

export default defineBackground(() => {
  chrome.runtime.onMessage.addListener((request: BridgeRequest, _sender, sendResponse) => {
    void (async () => {
      try {
        let response: BridgeResponse;
        switch (request.kind) {
          case "settings:get":
            response = await handleSettingsGet();
            break;
          case "settings:set":
            response = await handleSettingsSet(request.patch);
            break;
          case "notify:scan-complete":
            response = await handleNotify(request);
            break;
          case "badge:set":
            response = await handleBadgeSet(request.text, request.color);
            break;
          case "badge:clear":
            response = await handleBadgeClear();
            break;
          case "ping":
            response = { ok: true, kind: "ping", pong: Date.now() };
            break;
        }
        sendResponse(response);
      } catch (err) {
        sendResponse({
          ok: false,
          kind: request.kind,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    })();
    return true;
  });

  chrome.notifications?.onClicked.addListener(() => {
    void chrome.action.openPopup?.().catch(() => {
      /* popup may not be available on this browser */
    });
  });

  chrome.runtime.onInstalled.addListener(() => {
    void setBadge("");
  });
});

// Re-export message helper for tests that mock this entrypoint.
export { sendBridge };
