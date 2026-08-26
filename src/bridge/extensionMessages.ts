/**
 * Typed message bus for content-script ↔ service-worker.
 *
 * The content script owns the page DOM/Shadow Root and the scanner;
 * the service worker owns chrome.notifications and (later) chrome.alarms.
 * Messages are typed end-to-end so background handlers can rely on the
 * `kind` discriminator.
 */

import type { ScanDiff, AppSettings } from "@domain/types";

export type BridgeRequest =
  | { kind: "settings:get" }
  | { kind: "settings:set"; patch: Partial<AppSettings> }
  | {
      kind: "notify:scan-complete";
      diff: ScanDiff;
      username: string;
    }
  | { kind: "badge:set"; text: string; color?: string }
  | { kind: "badge:clear" }
  | { kind: "ping" };

export type BridgeResponse =
  | { ok: true; kind: "settings:get"; settings: AppSettings }
  | { ok: true; kind: "settings:set"; settings: AppSettings }
  | { ok: true; kind: "notify:scan-complete"; notificationId?: string }
  | { ok: true; kind: "badge:set" }
  | { ok: true; kind: "badge:clear" }
  | { ok: true; kind: "ping"; pong: number }
  | { ok: false; kind: BridgeRequest["kind"]; error: string };

const MESSAGE_TIMEOUT_MS = 5000;

export async function sendBridge<R extends BridgeResponse>(
  request: BridgeRequest,
): Promise<R> {
  return new Promise<R>((resolve, reject) => {
    if (typeof chrome === "undefined" || !chrome.runtime?.sendMessage) {
      reject(new Error("Bridge unavailable: chrome.runtime not present"));
      return;
    }
    const timer = setTimeout(() => {
      reject(new Error(`Bridge timeout: ${request.kind}`));
    }, MESSAGE_TIMEOUT_MS);

    try {
      chrome.runtime.sendMessage(request, (response: R | undefined) => {
        clearTimeout(timer);
        const lastError = chrome.runtime?.lastError;
        if (lastError) {
          reject(new Error(lastError.message ?? "Bridge runtime error"));
          return;
        }
        if (!response) {
          reject(new Error(`Bridge returned no response for ${request.kind}`));
          return;
        }
        resolve(response);
      });
    } catch (err) {
      clearTimeout(timer);
      reject(err instanceof Error ? err : new Error(String(err)));
    }
  });
}

export function sendBridgeFireAndForget(request: BridgeRequest): void {
  if (typeof chrome === "undefined" || !chrome.runtime?.sendMessage) return;
  try {
    chrome.runtime.sendMessage(request);
  } catch {
    /* ignore */
  }
}
