/**
 * Username normalization helpers. Per IMPLEMENTATION_PLAN §5, snapshot
 * members are stored lower-case, no leading "@", no trailing slash.
 *
 * Instagram usernames follow [a-z0-9._] with <=30 chars. We are
 * deliberately permissive at the input boundary and strict when
 * deciding whether a string is a "valid" username for snapshot
 * purposes.
 */

const USERNAME_REGEX = /^[a-z0-9._]{1,30}$/;

/** Lower-case, strip leading "@", strip trailing "/", trim whitespace. */
export function normalizeUsername(input: string | null | undefined): string {
  if (!input) return "";
  let s = String(input).trim().toLowerCase();
  while (s.startsWith("@")) s = s.slice(1);
  while (s.endsWith("/")) s = s.slice(0, -1);
  // Decode html-escaped slashes defensively (DOM sometimes yields "/").
  s = s.replace(/\\u002f|\\u002F/g, "/");
  // Drop path/query components if any leaked in.
  const slash = s.indexOf("/");
  if (slash >= 0) s = s.slice(0, slash);
  return s.trim();
}

/**
 * Extract username from an Instagram profile href such as
 * "https://www.instagram.com/john.doe/" or "/john.doe?hl=en".
 * Returns empty string if the URL does not look like a profile link.
 */
export function usernameFromProfileUrl(href: string | null | undefined): string {
  if (!href) return "";
  try {
    const url = href.startsWith("http") ? new URL(href) : new URL(href, "https://www.instagram.com");
    // Strip /reel/, /stories/, /p/, /explore/, etc.
    const path = url.pathname.replace(/^\/+|\/+$/g, "");
    if (!path) return "";
    const segments = path.split("/").filter(Boolean);
    if (segments.length === 0) return "";
    const first = segments[0]!;
    // Reserved paths are not usernames.
    if (RESERVED_PATH_SEGMENTS.has(first.toLowerCase())) return "";
    const username = normalizeUsername(first);
    return isValidUsername(username) ? username : "";
  } catch {
    // Fall back to a best-effort regex parse for malformed URLs.
    const match = href.match(/instagram\.com\/([^/?#]+)/i);
    const username = normalizeUsername(match ? match[1] : href);
    return isValidUsername(username) ? username : "";
  }
}

const RESERVED_PATH_SEGMENTS = new Set([
  "p",
  "reel",
  "reels",
  "stories",
  "explore",
  "accounts",
  "direct",
  "tv",
  "tags",
  "locations",
  "developer",
  "about",
  "legal",
  "help",
  "session",
  "language",
]);

/** True if the normalized username is plausible for Instagram storage. */
export function isValidUsername(value: string): boolean {
  return USERNAME_REGEX.test(value);
}

/** Build the canonical profile URL for a normalized username. */
export function profileUrlFor(username: string): string {
  return `https://www.instagram.com/${normalizeUsername(username)}/`;
}
