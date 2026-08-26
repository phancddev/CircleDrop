import { getDb } from "./db";
import type { AppSettings, ThemeMode } from "@domain/types";

const DEFAULT_SETTINGS: AppSettings = {
  theme: "system",
  notificationsEnabled: true,
  retentionMonths: "forever",
  keepPartialSnapshots: false,
  activeTransport: "auto",
};

export async function getSettings(): Promise<AppSettings> {
  const row = await getDb().settings.get("singleton");
  if (!row) return DEFAULT_SETTINGS;
  return { ...DEFAULT_SETTINGS, ...row.value };
}

export async function saveSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
  const next = { ...(await getSettings()), ...patch };
  await getDb().settings.put({
    key: "singleton",
    value: next,
    updatedAt: Date.now(),
  });
  return next;
}

export async function resetSettings(): Promise<void> {
  await getDb().settings.delete("singleton");
}

/**
 * Lightweight mirror into chrome.storage.local so background can
 * access settings synchronously without opening IndexedDB.
 * No snapshot data ever crosses chrome.storage.
 */
export async function syncSettingsToChromeStorage(settings: AppSettings): Promise<void> {
  try {
    if (typeof chrome === "undefined" || !chrome.storage?.local) return;
    await chrome.storage.local.set({ circledrop_settings: settings });
  } catch {
    /* ignore: content-script may not have storage access */
  }
}

export { DEFAULT_SETTINGS };
export type { ThemeMode };
