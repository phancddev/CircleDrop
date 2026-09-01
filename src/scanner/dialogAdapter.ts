import type { ProfileNode, Relation } from "@domain/types";
import { ScannerError } from "./scannerErrors";
import { collectFromSource, extractProfileFromDataset, type VisibleProfile } from "./usernameCollector";
import { diagnosticLog } from "@diagnostics/logger";

/**
 * Abstraction over the Instagram followers/following dialog.
 *
 * Per IMPLEMENTATION_PLAN §6 the adapter must not hard-code a single
 * selector; multiple strategies are tried in priority order. The DOM
 * scanner drives this object and treats it as opaque.
 */
export interface InstagramListDialog {
  readonly relation: Relation;
  readonly scrollContainer: HTMLElement;
  /** Snapshot of currently rendered profile rows. */
  readVisibleProfiles(): Iterable<VisibleProfile>;
  /** True when scrollbar is at the bottom (within 2px tolerance). */
  isAtEnd(): boolean;
  /** Close the dialog (clicks outside or presses Escape). */
  close(): Promise<void>;
}

const DIALOG_TIMEOUT_MS = 10_000;
const RELATION_TRIGGER_TIMEOUT_MS = 15_000;
const RELATION_TRIGGER_POLL_MS = 150;
const DIALOG_OBSERVER_TIMEOUT_MS = 10 * 60 * 1000; // 10 min hard cap
const MAX_SCROLL_ITERATIONS = 2_500;
const SCROLL_DELAY_MIN_MS = 350;
const SCROLL_DELAY_MAX_MS = 700;
const NO_GROWTH_LIMIT = 8;
const END_CONFIRM_LIMIT = 4;
const STALL_RECOVERY_MIN_MS = 900;
const STALL_RECOVERY_MAX_MS = 1400;

const CHALLENGE_INDICATORS = [
  "Try again later",
  "Please wait a few minutes",
  "We restrict certain activity",
  "suspicious activity",
  "challenge_required",
];

export interface DomAdapterOptions {
  /** Override for tests; default uses real `document`. */
  documentImpl?: Document;
  /** Override for tests; default uses real `window`. */
  windowImpl?: Window;
  /** Test seam: override timing/randomness. */
  now?: () => number;
  /** Test seam: override `requestIdleCallback` to deterministic await. */
  awaiter?: (ms: number) => Promise<void>;
  /** Hook for collecting nodes during the scan, for tests. */
  onProgress?: (state: { count: number; elapsedMs: number; iteration: number }) => void;
}

export class InstagramDomDialogAdapter {
  readonly relation: Relation;
  readonly document: Document;
  readonly window: Window;
  private readonly awaiter: (ms: number) => Promise<void>;

  constructor(relation: Relation, options: DomAdapterOptions = {}) {
    this.relation = relation;
    this.document = options.documentImpl ?? (typeof document !== "undefined" ? document : ({} as Document));
    this.window =
      options.windowImpl ??
      (typeof window !== "undefined" ? window : ({} as Window & typeof globalThis));
    this.awaiter = options.awaiter ?? defaultAwaiter();
  }

  /** Open the dialog for this relation by clicking the matching profile link. */
  async openDialog(): Promise<InstagramListDialog> {
    const trigger = await waitForRelationTrigger(
      this.document,
      this.relation,
      RELATION_TRIGGER_TIMEOUT_MS,
      this.awaiter,
    );
    if (!trigger) {
      diagnosticLog("warn", "dom.relation_trigger_missing", {
        relation: this.relation,
        profileAnchors: countProfileRelationAnchors(this.document),
        dialogsPresent: this.document.querySelectorAll('[role="dialog"], [aria-modal="true"]').length,
        documentReadyState: this.document.readyState,
      });
      throw new ScannerError(
        "dom-dialog-not-found",
        `Could not locate the "${this.relation}" control after waiting for the profile page to load.`,
        { retryable: true },
      );
    }

    diagnosticLog("info", "dom.relation_trigger_found", {
      relation: this.relation,
      tag: trigger.tagName.toLowerCase(),
      source: relationTriggerSource(trigger, this.relation),
    });
    trigger.click();

    const dialogRoot = await waitForDialogRoot(this.document, DIALOG_TIMEOUT_MS, this.awaiter);
    if (!dialogRoot) {
      throw new ScannerError(
        "dom-dialog-not-found",
        `Followers/Following dialog did not open within ${DIALOG_TIMEOUT_MS / 1000}s.`,
        { retryable: true },
      );
    }

    const scrollContainer = findScrollContainer(dialogRoot);
    if (!scrollContainer) {
      throw new ScannerError(
        "dom-selector-stale",
        "Scroll container inside dialog not found; Instagram UI may have changed.",
        { retryable: false },
      );
    }

    return new DialogHandle(this.relation, dialogRoot, scrollContainer, this.window, this.awaiter);
  }
}

class DialogHandle implements InstagramListDialog {
  readonly relation: Relation;
  readonly scrollContainer: HTMLElement;
  private readonly root: HTMLElement;
  private readonly window: Window;
  private closed = false;

  constructor(
    relation: Relation,
    root: HTMLElement,
    scrollContainer: HTMLElement,
    window: Window,
    _awaiter: (ms: number) => Promise<void>,
  ) {
    this.relation = relation;
    this.root = root;
    this.scrollContainer = scrollContainer;
    this.window = window;
  }

  *readVisibleProfiles(): Iterable<VisibleProfile> {
    if (this.closed) return;
    const seen = new Set<string>();
    for (const profile of collectFromSource({ root: this.scrollContainer })) {
      if (!seen.has(profile.username)) { seen.add(profile.username); yield profile; }
    }
    for (const profile of collectFromSource({ root: this.root })) {
      if (!seen.has(profile.username)) { seen.add(profile.username); yield profile; }
    }
    // Fallback: dataset-based extraction for non-anchor rows
    const items = this.scrollContainer.querySelectorAll<HTMLElement>(
      "div, li, article, section",
    );
    for (const item of items) {
      const profile = extractProfileFromDataset(item);
      if (profile && !seen.has(profile.username)) { seen.add(profile.username); yield profile; }
    }
  }

  isAtEnd(): boolean {
    const el = this.scrollContainer;
    const tolerance = 2;
    return el.scrollTop + el.clientHeight >= el.scrollHeight - tolerance;
  }

  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    // Press Escape (Instagram listens on document for closing dialogs)
    const ev = new KeyboardEvent("keydown", { key: "Escape", bubbles: true });
    this.window.document.dispatchEvent(ev);
  }
}

/**
 * Drive the DOM adapter until end-of-list or stop conditions.
 * Returns the final ProfileNode list plus a structured stop reason.
 */
export interface DomScanOutcome {
  members: ProfileNode[];
  endedNaturally: boolean;
  stopReason: "end-of-list" | "no-growth" | "aborted" | "timeout" | "iterations" | "challenge";
}

export async function driveDomScan(args: {
  adapter: InstagramDomDialogAdapter;
  signal: AbortSignal;
  onProgress?: (state: { count: number; elapsedMs: number; iteration: number }) => void;
}): Promise<DomScanOutcome> {
  const { adapter, signal, onProgress } = args;
  const dialog = await adapter.openDialog();
  const dedupe = new Map<string, ProfileNode>();
  const start = Date.now();
  const collectVisibleProfiles = () => {
    for (const profile of dialog.readVisibleProfiles()) {
      const key = profile.username.toLowerCase();
      if (!dedupe.has(key)) {
        dedupe.set(key, { username: key });
      }
    }
  };
  const observer = new MutationObserver(collectVisibleProfiles);
  observer.observe(dialog.scrollContainer, { childList: true, subtree: true });

  let lastScrollHeight = -1;
  let noGrowthIterations = 0;
  let iteration = 0;
  let endedNaturally = false;
  let stopReason: DomScanOutcome["stopReason"] = "aborted";

  try {
    while (iteration < MAX_SCROLL_ITERATIONS) {
      if (signal.aborted) {
        stopReason = "aborted";
        break;
      }
      if (Date.now() - start > DIALOG_OBSERVER_TIMEOUT_MS) {
        stopReason = "timeout";
        break;
      }

      const membersBeforeRead = dedupe.size;
      collectVisibleProfiles();

      if (detectChallenge(dialog.scrollContainer)) {
        stopReason = "challenge";
        break;
      }

      const scrollHeight = dialog.scrollContainer.scrollHeight;
      const grew = scrollHeight !== lastScrollHeight || dedupe.size !== membersBeforeRead;
      const atEnd = dialog.isAtEnd();
      if (grew) {
        noGrowthIterations = 0;
        lastScrollHeight = scrollHeight;
      } else {
        noGrowthIterations += 1;
      }

      // Virtualized lists can look finished after one viewport. Confirm
      // end-of-list with extra waits so remaining users are not skipped.
      if (atEnd && !grew && noGrowthIterations >= END_CONFIRM_LIMIT) {
        endedNaturally = true;
        stopReason = "end-of-list";
        break;
      }

      if (!grew && noGrowthIterations >= NO_GROWTH_LIMIT) {
        dialog.scrollContainer.scrollTop = dialog.scrollContainer.scrollHeight;
        await randomDelay(STALL_RECOVERY_MIN_MS, STALL_RECOVERY_MAX_MS, signal);
        const sizeBeforeRecovery = dedupe.size;
        collectVisibleProfiles();
        if (dedupe.size > sizeBeforeRecovery) {
          noGrowthIterations = 0;
          lastScrollHeight = dialog.scrollContainer.scrollHeight;
        } else if (dialog.isAtEnd()) {
          endedNaturally = true;
          stopReason = "end-of-list";
          break;
        } else {
          stopReason = "no-growth";
          break;
        }
      }

      const stepPx = Math.max(80, dialog.scrollContainer.clientHeight * 0.8);
      if (atEnd || noGrowthIterations > 0) {
        dialog.scrollContainer.scrollTop = dialog.scrollContainer.scrollHeight;
      } else {
        dialog.scrollContainer.scrollBy({ top: stepPx });
      }
      iteration += 1;
      onProgress?.({ count: dedupe.size, elapsedMs: Date.now() - start, iteration });
      await randomDelay(SCROLL_DELAY_MIN_MS, SCROLL_DELAY_MAX_MS, signal);
    }

    if (iteration >= MAX_SCROLL_ITERATIONS && stopReason === "aborted") {
      stopReason = "iterations";
    }
  } finally {
    observer.disconnect();
    await dialog.close().catch(() => {
      /* ignore close failures */
    });
  }

  return {
    members: Array.from(dedupe.values()),
    endedNaturally,
    stopReason,
  };
}

function detectChallenge(container: HTMLElement): boolean {
  const text = container.textContent ?? "";
  return CHALLENGE_INDICATORS.some((needle) => text.includes(needle));
}

function findRelationTrigger(doc: Document, relation: Relation): HTMLElement | null {
  const allLinks = Array.from(doc.querySelectorAll<HTMLAnchorElement>("a[href]"));

  // Instagram's current profile UI uses stable paths such as
  // /<username>/followers/ while the visible text contains a count
  // ("1,234 followers"). Prefer the href over localized display text.
  for (const link of allLinks) {
    if (hrefMatchesRelation(link.getAttribute("href"), relation, doc)) return link;
  }

  for (const link of allLinks) {
    if (elementLabelMatchesRelation(link, relation)) return link;
  }

  // Some Instagram builds render the counters as buttons or role=link
  // elements and attach SPA navigation without an href.
  const controls = Array.from(
    doc.querySelectorAll<HTMLElement>('button, [role="link"], [role="button"]'),
  );
  for (const control of controls) {
    if (elementLabelMatchesRelation(control, relation)) return control;
  }
  return null;
}

async function waitForRelationTrigger(
  doc: Document,
  relation: Relation,
  timeoutMs: number,
  awaiter: (ms: number) => Promise<void>,
): Promise<HTMLElement | null> {
  const maxAttempts = Math.max(1, Math.ceil(timeoutMs / RELATION_TRIGGER_POLL_MS));
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const trigger = findRelationTrigger(doc, relation);
    if (trigger) return trigger;
    await awaiter(RELATION_TRIGGER_POLL_MS);
  }
  return null;
}

function hrefMatchesRelation(
  href: string | null,
  relation: Relation,
  doc: Document,
): boolean {
  if (!href) return false;
  try {
    const base = doc.defaultView?.location.href ?? "https://www.instagram.com/";
    const url = new URL(href, base);
    if (!/(^|\.)instagram\.com$/i.test(url.hostname)) return false;
    const segments = url.pathname.split("/").filter(Boolean);
    return segments.length >= 2 && segments[segments.length - 1]?.toLowerCase() === relation;
  } catch {
    return new RegExp(`/${relation}/?(?:[?#]|$)`, "i").test(href);
  }
}

function elementLabelMatchesRelation(element: HTMLElement, relation: Relation): boolean {
  const labels = [
    element.textContent,
    element.getAttribute("aria-label"),
    element.getAttribute("title"),
  ];
  const word = relation === "followers" ? "followers?" : "following";
  const pattern = new RegExp(`(^|[\\s\\d,.])${word}([\\s\\d,.]|$)`, "i");
  return labels.some((label) => pattern.test((label ?? "").trim()));
}

function relationTriggerSource(element: HTMLElement, relation: Relation): string {
  if (hrefMatchesRelation(element.getAttribute("href"), relation, element.ownerDocument)) {
    return "href";
  }
  if (element.getAttribute("aria-label")) return "aria-label";
  return "visible-label";
}

function countProfileRelationAnchors(doc: Document): number {
  return Array.from(doc.querySelectorAll<HTMLAnchorElement>("a[href]")).filter(
    (link) =>
      hrefMatchesRelation(link.getAttribute("href"), "followers", doc) ||
      hrefMatchesRelation(link.getAttribute("href"), "following", doc),
  ).length;
}

async function waitForDialogRoot(
  doc: Document,
  timeoutMs: number,
  awaiter: (ms: number) => Promise<void>,
): Promise<HTMLElement | null> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const dialog = doc.querySelector<HTMLElement>(
      '[role="dialog"], [aria-modal="true"], div[aria-label][role="dialog"]',
    );
    if (dialog) return dialog;
    await awaiter(150);
  }
  return null;
}

function findScrollContainer(dialogRoot: HTMLElement): HTMLElement | null {
  // Walk descendants, prefer element whose scrollHeight > clientHeight
  // and which contains at least one anchor to a profile.
  let best: HTMLElement | null = null;
  let bestOverflow = -Infinity;
  const candidates = dialogRoot.querySelectorAll<HTMLElement>("div, ul, ol, section");
  for (const el of candidates) {
    const overflow = el.scrollHeight - el.clientHeight;
    const hasAnchors = el.querySelector('a[href^="/"]');
    if (!hasAnchors) continue;
    if (overflow > bestOverflow) {
      best = el;
      bestOverflow = overflow;
    }
  }
  return best;
}

function randomDelay(min: number, max: number, signal: AbortSignal): Promise<void> {
  const ms = min + Math.floor(Math.random() * Math.max(1, max - min));
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new ScannerError("aborted", "Scan aborted during wait", { retryable: false }));
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

function defaultAwaiter(): (ms: number) => Promise<void> {
  return (ms) =>
    new Promise((resolve) => {
      const id = (globalThis as { setTimeout?: (cb: () => void, ms: number) => unknown })
        .setTimeout;
      if (typeof id === "function") {
        id(() => resolve(), ms);
      } else {
        resolve();
      }
    });
}
