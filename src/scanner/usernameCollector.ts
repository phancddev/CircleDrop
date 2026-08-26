import { usernameFromProfileUrl } from "@domain/normalize";

/**
 * Read profile usernames from anchors inside a dialog scroll container.
 * Implements the priority from IMPLEMENTATION_PLAN §6:
 *   1) Anchor with `href="/<username>/"`
 *   2) Semantic / data-* attributes
 *   3) Limited fallback text parser (never read arbitrary text)
 *
 * Returned structure is iterable-friendly: callers can loop without
 * materializing an intermediate array.
 */

export interface VisibleProfile {
  username: string;
  href: string;
}

export interface UsernameSource {
  /** Iterable of anchor-ish elements; we filter to profile links. */
  readonly root: ParentNode;
  /** Optional pre-filter for the container (e.g. dialog role). */
  readonly containerHint?: HTMLElement;
}

const HREF_PROFILE_REGEX = /^\/[A-Za-z0-9._]{1,30}\/?$/;

export function* collectFromSource(source: UsernameSource): Iterable<VisibleProfile> {
  const root = source.containerHint ?? source.root;
  if (!root) return;
  const anchors = root.querySelectorAll<HTMLAnchorElement>("a[href]");
  for (const anchor of anchors) {
    const profile = extractProfile(anchor);
    if (profile) yield profile;
  }
}

export function extractProfile(anchor: HTMLAnchorElement): VisibleProfile | null {
  const href = anchor.getAttribute("href");
  if (!href) return null;
  const username = usernameFromProfileUrl(href);
  if (!username) return null;
  if (!HREF_PROFILE_REGEX.test("/" + username)) return null;
  return { username: username.toLowerCase(), href };
}

/**
 * Defensive alternative when anchors are missing: read data-* attributes
 * that Instagram has been observed to use. We deliberately do NOT read
 * plain textContent because that picks up display names.
 */
export function extractProfileFromDataset(el: HTMLElement): VisibleProfile | null {
  const candidates = [
    el.dataset.username,
    el.dataset.testId,
    el.getAttribute("aria-label"),
    el.querySelector("[data-username]")?.getAttribute("data-username") ?? null,
    el.querySelector("[data-testid='user-username']")?.textContent ?? null,
  ];
  for (const c of candidates) {
    if (!c) continue;
    const trimmed = c.trim().replace(/^@/, "");
    if (/^[A-Za-z0-9._]{1,30}$/.test(trimmed)) {
      const username = trimmed.toLowerCase();
      return { username, href: `/${username}/` };
    }
  }
  return null;
}
