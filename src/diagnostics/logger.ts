const STORAGE_KEY = "circledrop_diagnostic_logs";
const MAX_ENTRIES = 300;
const MAX_STRING_LENGTH = 500;

export type DiagnosticLevel = "info" | "warn" | "error";

export interface DiagnosticEntry {
  timestamp: string;
  level: DiagnosticLevel;
  event: string;
  details?: Record<string, unknown>;
}

let writeQueue: Promise<void> = Promise.resolve();

/**
 * Store a small, sanitized diagnostic event locally. Never pass usernames,
 * cookies, tokens, response bodies, follower lists, request URLs, or IDs.
 */
export function diagnosticLog(
  level: DiagnosticLevel,
  event: string,
  details?: Record<string, unknown>,
): void {
  const entry: DiagnosticEntry = {
    timestamp: new Date().toISOString(),
    level,
    event: sanitizeText(event),
    ...(details ? { details: sanitizeDetails(details) } : {}),
  };

  writeQueue = writeQueue
    .then(async () => {
      const current = await readLogs();
      current.push(entry);
      await writeLogs(current.slice(-MAX_ENTRIES));
    })
    .catch(() => {
      // Diagnostics must never break a scan.
    });
}

export async function getDiagnosticLogs(): Promise<DiagnosticEntry[]> {
  await writeQueue;
  return readLogs();
}

export async function clearDiagnosticLogs(): Promise<void> {
  await writeQueue;
  if (!hasStorage()) return;
  await chrome.storage.local.remove(STORAGE_KEY);
}

export async function buildDiagnosticReport(): Promise<string> {
  const entries = await getDiagnosticLogs();
  const header = [
    "CircleDrop diagnostic report",
    `Generated: ${new Date().toISOString()}`,
    `App version: ${typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "unknown"}`,
    `User agent: ${typeof navigator !== "undefined" ? navigator.userAgent : "unknown"}`,
    "Privacy: usernames, account IDs, cookies, tokens, cursors, request URLs and response bodies are not logged.",
    "",
  ];
  const body = entries.map((entry) => JSON.stringify(entry));
  return [...header, ...body].join("\n");
}

async function readLogs(): Promise<DiagnosticEntry[]> {
  if (!hasStorage()) return [];
  const stored = (await chrome.storage.local.get(STORAGE_KEY)) as Record<string, unknown>;
  const value = stored[STORAGE_KEY];
  return Array.isArray(value) ? (value as DiagnosticEntry[]) : [];
}

async function writeLogs(entries: DiagnosticEntry[]): Promise<void> {
  if (!hasStorage()) return;
  await chrome.storage.local.set({ [STORAGE_KEY]: entries });
}

function hasStorage(): boolean {
  return typeof chrome !== "undefined" && Boolean(chrome.storage?.local);
}

function sanitizeDetails(details: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(details)) {
    if (isSensitiveKey(key)) {
      result[key] = "[redacted]";
      continue;
    }
    result[key] = sanitizeValue(value);
  }
  return result;
}

function sanitizeValue(value: unknown): unknown {
  if (value === null || typeof value === "boolean" || typeof value === "number") return value;
  if (typeof value === "string") {
    if (/^https?:\/\//i.test(value)) {
      try {
        const url = new URL(value);
        return `${url.origin}${url.pathname}`;
      } catch {
        return "[invalid-url]";
      }
    }
    return sanitizeText(value);
  }
  if (Array.isArray(value)) return `[array:${value.length}]`;
  if (typeof value === "object") return "[object]";
  return String(value);
}

function sanitizeText(value: string): string {
  return value
    .replace(/https?:\/\/\S+/gi, "[url]")
    .replace(/ds_user_id\s*[=:]\s*\d+/gi, "ds_user_id=[redacted]")
    .replace(/bearer\s+\S+/gi, "Bearer [redacted]")
    .replace(/@[a-z0-9._]{1,30}/gi, "@[redacted]")
    .replace(/\b\d{5,}\b/g, "[id]")
    .replace(/[\r\n]+/g, " ")
    .slice(0, MAX_STRING_LENGTH);
}

function isSensitiveKey(key: string): boolean {
  return /(cookie|token|password|secret|authorization|username|user_?id|ds_?user|cursor|url|response|members|nodes)/i.test(
    key,
  );
}
