import "fake-indexeddb/auto";
import "@testing-library/jest-dom/vitest";

// jsdom does not implement matchMedia; CircleDrop tokens may read it.
if (typeof window !== "undefined" && !window.matchMedia) {
  window.matchMedia = (query: string) =>
    ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
    }) as MediaQueryList;
}

// jsdom does not implement Worker; provide a no-op stub so the diff
// client transparently falls back to inline calculation.
if (typeof globalThis.Worker === "undefined") {
  class NoopWorker {
    onmessage: ((e: MessageEvent) => void) | null = null;
    onerror: ((e: ErrorEvent) => void) | null = null;
    addEventListener() {}
    removeEventListener() {}
    postMessage() {}
    terminate() {}
    addEventListener2?: never;
    removeEventListener2?: never;
  }
  (globalThis as unknown as { Worker: typeof Worker }).Worker =
    NoopWorker as unknown as typeof Worker;
}

if (typeof globalThis.PointerEvent === "undefined") {
  (globalThis as unknown as { PointerEvent: typeof PointerEvent }).PointerEvent =
    MouseEvent as unknown as typeof PointerEvent;
}

if (typeof globalThis.localStorage === "undefined" || !globalThis.localStorage) {
  const memory = new Map<string, string>();
  const storage: Storage = {
    get length() {
      return memory.size;
    },
    clear() {
      memory.clear();
    },
    getItem(key: string) {
      return memory.has(key) ? memory.get(key)! : null;
    },
    key(index: number) {
      return [...memory.keys()][index] ?? null;
    },
    removeItem(key: string) {
      memory.delete(key);
    },
    setItem(key: string, value: string) {
      memory.set(key, String(value));
    },
  };
  Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true });
  if (typeof window !== "undefined") {
    Object.defineProperty(window, "localStorage", { value: storage, configurable: true });
  }
}

// jsdom lacks ResizeObserver/IntersectionObserver stubs for some RHF consumers.
class NoopResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
(globalThis as unknown as { ResizeObserver?: typeof ResizeObserver }).ResizeObserver =
  NoopResizeObserver as unknown as typeof ResizeObserver;

// Provide chrome.runtime.lastError shape expected by extensionMessages bridge.
(globalThis as unknown as { chrome: unknown }).chrome = {
  runtime: {
    lastError: undefined,
    sendMessage: () => undefined,
  },
  storage: {
    local: {
      get: async () => ({}),
      set: async () => undefined,
      remove: async () => undefined,
    },
  },
  notifications: {
    create: async () => "id",
  },
};
