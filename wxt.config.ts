import { defineConfig } from "wxt";
import tsconfigPaths from "vite-tsconfig-paths";

/**
 * WXT configuration.
 *
 * Most manifest details (content script matching, background service
 * worker registration, action default) are auto-generated from files
 * in `entrypoints/`. We only declare manifest-level metadata here.
 */
export default defineConfig({
  srcDir: ".",
  outDir: ".output",

  manifest: () => ({
    name: "CircleDrop",
    short_name: "CircleDrop",
    description:
      "Local-first Instagram follower/following snapshot & diff. No password, no backend, no upload.",
    version: "0.1.0",

    // Minimal permissions per IMPLEMENTATION_PLAN §3 / §13.
    permissions: ["storage", "notifications"],
    host_permissions: ["https://*.instagram.com/*"],

    // Never allow remote code.
    content_security_policy: {
      extension_pages: "script-src 'self'; object-src 'self'",
    },

    icons: {
      "16": "icons/icon-16.png",
      "32": "icons/icon-32.png",
      "48": "icons/icon-48.png",
      "128": "icons/icon-128.png",
    },

    web_accessible_resources: [
      {
        resources: ["icons/*.svg"],
        matches: ["https://*.instagram.com/*"],
      },
    ],
  }),

  vite: () => ({
    plugins: [tsconfigPaths()],
    esbuild: {
      // Chrome's unpacked-extension loader rejects Unicode noncharacters
      // such as Dexie's literal U+FFFF and reports them as invalid UTF-8.
      charset: "ascii",
    },
    build: {
      sourcemap: false,
      target: "esnext",
    },
    define: {
      __APP_VERSION__: JSON.stringify(process.env.npm_package_version ?? "0.1.0"),
    },
  }),
});
