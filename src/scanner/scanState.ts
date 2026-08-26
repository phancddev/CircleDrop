import type { ScanProgressEvent, InstagramScannerConfig } from "./instagramScanner";

export type { ScanProgressEvent, InstagramScannerConfig };

/** Build an AbortController wrapper that also emits a custom event for cancel(). */
export function createScanController(): { controller: AbortController; cancel: () => void } {
  const controller = new AbortController();
  return {
    controller,
    cancel: () => controller.abort(),
  };
}
