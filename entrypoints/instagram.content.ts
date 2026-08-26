/**
 * CircleDrop content script.
 *
 * Mounts a single Shadow DOM root at the end of <body> and renders
 * the React app inside it. Uses `createRoot` so the same React tree
 * survives HMR during development. No host-page CSS is touched.
 *
 * Per IMPLEMENTATION_PLAN §7:
 *   - Unique root <div id="circledrop-root">
 *   - z-index 2147483000 (close to max but not over)
 *   - Launcher is fixed; panel is fixed
 *   - No interference with Instagram scroll/layout
 */

import React from "react";
import { createRoot, type Root } from "react-dom/client";
import { defineContentScript } from "wxt/sandbox";
import { App } from "../src/components/App";
import { detectActiveAccount } from "../src/scanner/activeAccount";
import { getSettings } from "../src/storage/settingsRepository";
import panelCss from "../src/styles/panel.css?inline";

const ROOT_ID = "circledrop-root";

function ensureHost(): HTMLElement {
  let host = document.getElementById(ROOT_ID);
  if (host) return host;
  host = document.createElement("div");
  host.id = ROOT_ID;
  host.style.all = "initial";
  host.style.position = "fixed";
  host.style.inset = "0";
  host.style.zIndex = "2147483000";
  host.style.pointerEvents = "none";
  document.body.appendChild(host);
  return host;
}

function attachShadow(host: HTMLElement): ShadowRoot {
  if (host.shadowRoot) return host.shadowRoot;
  const root = host.attachShadow({ mode: "open" });
  return root;
}

function injectThemeRoot(root: ShadowRoot): HTMLElement {
  let themeRoot = root.querySelector<HTMLElement>("[data-theme-root]");
  if (!themeRoot) {
    themeRoot = document.createElement("div");
    themeRoot.setAttribute("data-theme-root", "");
    const style = document.createElement("style");
    style.textContent = panelCss;
    root.appendChild(style);
    root.appendChild(themeRoot);
  }
  return themeRoot;
}

let mountedRoot: Root | null = null;

export default defineContentScript({
  matches: ["https://*.instagram.com/*"],
  runAt: "document_idle",
  cssInjectionMode: "ui",

  async main(ctx) {
    const host = ensureHost();
    const shadow = attachShadow(host);
    const themeRoot = injectThemeRoot(shadow);

    const settings = await safeGetSettings();
    host.setAttribute("data-theme", settings.theme);

    if (!mountedRoot) {
      mountedRoot = createRoot(themeRoot);
    }
    mountedRoot.render(
      React.createElement(App, { initialSettings: settings }),
    );

    ctx.onInvalidated(() => {
      // Persist nothing; just unmount the React tree.
      mountedRoot?.unmount();
      mountedRoot = null;
    });
  },
});

async function safeGetSettings() {
  try {
    return await getSettings();
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn("[CircleDrop] failed to read settings:", err);
    return {
      theme: "system" as const,
      notificationsEnabled: true,
      retentionMonths: "forever" as const,
      keepPartialSnapshots: false,
      activeTransport: "auto" as const,
    };
  }
}

// dev-only logging
if (typeof window !== "undefined" && typeof location !== "undefined") {
  // eslint-disable-next-line no-console
  console.info(
    "[CircleDrop] mounted on",
    location.pathname,
    "as",
    detectActiveAccount()?.username ?? "(unknown)",
  );
}
