/**
 * Active-account detection for the content script.
 *
 * We never persist session credentials. If `ds_user_id` is required
 * for the internal GraphQL adapter we read it from document.cookie
 * in-memory only. If we cannot find a stable account identity the
 * scanner refuses to start.
 */

import type { ActiveInstagramAccount, Account } from "@domain/types";
import { ScannerError } from "./scannerErrors";
import { normalizeUsername, usernameFromProfileUrl } from "@domain/normalize";

const DS_USER_ID_REGEX = /ds_user_id=(\d+)/;

/**
 * Best-effort detection of the currently signed-in Instagram account.
 * Prefers the "logged-in user" link in the Instagram top bar, falling
 * back to the page's `<meta property="og:username">` when available.
 */
export function detectActiveAccount(doc: Document = document): ActiveInstagramAccount | null {
  const dsUserId = readDsUserId(doc);
  const embeddedAccount = dsUserId ? readAccountFromEmbeddedData(doc, dsUserId) : null;
  const username = embeddedAccount?.username ?? detectUsername(doc, Boolean(dsUserId));
  if (!username) return null;
  const userIdFromDom = embeddedAccount?.userId ?? readUserIdFromDom(doc);
  return {
    username,
    ...(dsUserId ? { dsUserId } : {}),
    ...(userIdFromDom ? { userId: userIdFromDom } : {}),
  };
}

export function hasActiveInstagramSession(doc: Document = document): boolean {
  return Boolean(readDsUserId(doc) || detectUsername(doc));
}

/**
 * Resolve the signed-in viewer when Instagram's navigation DOM does not expose
 * the profile link. This happens frequently while the SPA is still hydrating.
 * Requests are same-origin, use the browser's existing session, and never read
 * or persist passwords/tokens.
 */
export async function resolveActiveAccount(
  doc: Document = document,
  fetchImpl: typeof globalThis.fetch = globalThis.fetch.bind(globalThis),
): Promise<ActiveInstagramAccount | null> {
  const immediate = detectActiveAccount(doc);
  if (immediate) return immediate;

  const dsUserId = readDsUserId(doc);
  if (!dsUserId) return null;

  const endpoints = [
    "/api/v1/accounts/current_user/?edit=true",
    "/api/v1/accounts/edit/web_form_data/",
  ];
  for (const endpoint of endpoints) {
    try {
      const response = await fetchImpl(endpoint, {
        method: "GET",
        credentials: "include",
        headers: {
          Accept: "application/json",
          "X-IG-App-ID": "936619743392459",
          "X-Requested-With": "XMLHttpRequest",
        },
      });
      if (!response.ok) continue;
      const account = parseCurrentAccountResponse(await response.json(), dsUserId);
      if (account) return account;
    } catch {
      // Try the next same-origin endpoint. Account detection remains best effort.
    }
  }
  return null;
}

export function detectUsername(doc: Document = document, sessionConfirmed = false): string | null {
  // Only use links explicitly identified as the signed-in viewer's profile.
  // Never use the first generic nav link: Instagram includes links such as
  // /language/ and /explore/ there, which are not account usernames.
  const explicitProfileLinks = doc.querySelectorAll<Element>(
    [
      'a[href^="/"][aria-label="Profile"]',
      'a[href^="/"][aria-label="profile"]',
      'a[href^="/"][data-testid="user-avatar"]',
      'header a[href^="/"] img[alt*="profile picture" i]',
      'nav a[href^="/"] img[alt*="profile picture" i]',
      'a[href^="/"] svg[aria-label="Profile"]',
      'a[href^="/"] svg[aria-label="Trang cá nhân"]',
    ].join(","),
  );
  for (const element of explicitProfileLinks) {
    const link =
      element instanceof HTMLAnchorElement
        ? element
        : element.closest<HTMLAnchorElement>("a[href]");
    const username = usernameFromProfileUrl(link?.getAttribute("href"));
    if (username) return username;
  }

  // og:username meta tag (set by Instagram on profile pages)
  const og = doc.querySelector<HTMLMetaElement>('meta[property="og:username"]');
  const ogUsername = og?.content ? normalizeUsername(og.content) : "";
  if (ogUsername && (hasOwnProfileMarker(doc) || hasExplicitProfileLink(doc, ogUsername))) {
    return ogUsername;
  }

  // Edvin confirms login from ds_user_id. Once the session is confirmed,
  // the username in the current profile URL is safe to use for DOM scanning.
  if (sessionConfirmed && hasOwnProfileMarker(doc)) {
    const pathUsername = usernameFromCurrentProfilePath();
    if (pathUsername) return pathUsername;
  }

  return null;
}

function readDsUserId(doc: Document): string | undefined {
  const cookie = doc.cookie ?? "";
  const match = DS_USER_ID_REGEX.exec(cookie);
  return match ? match[1] : undefined;
}

function readAccountFromEmbeddedData(
  doc: Document,
  dsUserId: string,
): { username: string; userId: string } | null {
  const escapedId = escapeRegex(dsUserId);
  const patterns = [
    new RegExp(
      `"id"\\s*:\\s*"${escapedId}"[\\s\\S]{0,600}?"username"\\s*:\\s*"([A-Za-z0-9._]{1,30})"`,
    ),
    new RegExp(
      `"username"\\s*:\\s*"([A-Za-z0-9._]{1,30})"[\\s\\S]{0,600}?"id"\\s*:\\s*"${escapedId}"`,
    ),
    new RegExp(
      `"pk"\\s*:\\s*"?${escapedId}"?[\\s\\S]{0,600}?"username"\\s*:\\s*"([A-Za-z0-9._]{1,30})"`,
    ),
  ];

  for (const script of doc.querySelectorAll<HTMLScriptElement>("script")) {
    const text = script.textContent ?? "";
    if (!text.includes(dsUserId)) continue;
    for (const pattern of patterns) {
      const match = pattern.exec(text);
      const username = match?.[1] ? normalizeUsername(match[1]) : "";
      if (username) return { username, userId: dsUserId };
    }
  }
  return null;
}

export function parseCurrentAccountResponse(
  value: unknown,
  dsUserId?: string,
): ActiveInstagramAccount | null {
  if (!value || typeof value !== "object") return null;
  const root = value as Record<string, unknown>;
  const candidates = [root.user, root.form_data, root];
  for (const candidate of candidates) {
    if (!candidate || typeof candidate !== "object") continue;
    const record = candidate as Record<string, unknown>;
    const username =
      typeof record.username === "string" ? normalizeUsername(record.username) : "";
    if (!username) continue;
    const rawId = record.pk ?? record.id ?? dsUserId;
    const userId =
      typeof rawId === "string" || typeof rawId === "number" ? String(rawId) : undefined;
    return {
      username,
      ...(dsUserId ? { dsUserId } : {}),
      ...(userId ? { userId } : {}),
    };
  }
  return null;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function readUserIdFromDom(doc: Document): string | undefined {
  const scripts = doc.querySelectorAll<HTMLScriptElement>("script");
  for (const s of scripts) {
    const text = s.textContent ?? "";
    if (!text.includes("profile_pic_url") && !text.includes("logging_page_id")) continue;
    const match = /"profile_pic_url":"https:[^"]*?\/([^/]+)_[^/]+_[^/]+\.jpg"/.exec(text);
    if (match) return match[1];
    const fallback = /"id":"(\d{5,})"/.exec(text);
    if (fallback) return fallback[1];
  }
  return undefined;
}

/**
 * Ensure the user is currently on their own profile before scanning.
 * Per IMPLEMENTATION_PLAN §6, MVP only scans the viewer's own profile.
 */
export function assertOwnProfile(account: ActiveInstagramAccount, doc: Document = document): void {
  const og = doc.querySelector<HTMLMetaElement>('meta[property="og:username"]');
  const profileUsername = og?.content ? normalizeUsername(og.content) : null;
  const pathUsername = usernameFromCurrentProfilePath();

  const currentProfile = profileUsername || pathUsername;
  if (!currentProfile) {
    throw new ScannerError(
      "wrong-profile",
      "Open your own profile before running a scan.",
      { retryable: false },
    );
  }
  if (currentProfile !== account.username) {
    throw new ScannerError(
      "wrong-profile",
      `You are on @${currentProfile}, but you are signed in as @${account.username}.`,
      { retryable: false },
    );
  }
}

function usernameFromCurrentProfilePath(): string | null {
  if (typeof location === "undefined") return null;
  const match = location.pathname.match(/^\/([A-Za-z0-9._]{1,30})\/?$/);
  if (!match) return null;
  return usernameFromProfileUrl(`/${match[1]}/`) || null;
}

function hasOwnProfileMarker(doc: Document): boolean {
  if (doc.querySelector('a[href^="/accounts/edit"], a[href*="/accounts/edit/"]')) return true;
  const controls = doc.querySelectorAll<HTMLElement>("button, a[role='link']");
  return Array.from(controls).some((control) =>
    /^(edit profile|ch\u1ec9nh s\u1eeda trang c\u00e1 nh\u00e2n)$/i.test(
      (control.textContent ?? "").trim(),
    ),
  );
}

function hasExplicitProfileLink(doc: Document, username: string): boolean {
  const canonicalPath = `/${username}/`;
  return Array.from(
    doc.querySelectorAll<HTMLAnchorElement>(
      'a[href][aria-label="Profile"], a[href][aria-label="profile"], a[href][data-testid="user-avatar"]',
    ),
  ).some((link) => {
    const href = link.getAttribute("href") ?? "";
    return href === canonicalPath || href === canonicalPath.slice(0, -1);
  });
}

/** Convert an ActiveInstagramAccount into a stable Account identity. */
export function toAccountKey(account: ActiveInstagramAccount): Account {
  return {
    key: account.userId ?? account.dsUserId ?? account.username,
    username: account.username,
    lastSeenAt: Date.now(),
  };
}
