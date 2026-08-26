import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  test: {
    globals: true,
    environment: "jsdom",
    setupFiles: ["./tests/setup.ts"],
    include: ["tests/unit/**/*.{test,spec}.{ts,tsx}", "src/**/*.{test,spec}.{ts,tsx}"],
    exclude: ["node_modules", ".output", ".wxt", "tests/e2e/**"],
    coverage: {
      provider: "v8",
      reporter: ["text", "html", "lcov"],
      include: ["src/**/*.{ts,tsx}"],
      exclude: [
        "src/**/*.d.ts",
        "src/**/*.test.{ts,tsx}",
        "src/**/index.ts",
        "src/styles/**",
      ],
      thresholds: {
        lines: 70,
        functions: 70,
        branches: 60,
        statements: 70,
      },
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(root, "src"),
      "@components": path.resolve(root, "src/components"),
      "@scanner": path.resolve(root, "src/scanner"),
      "@storage": path.resolve(root, "src/storage"),
      "@diff": path.resolve(root, "src/diff"),
      "@domain": path.resolve(root, "src/domain"),
      "@bridge": path.resolve(root, "src/bridge"),
      "@styles": path.resolve(root, "src/styles"),
      "@diagnostics": path.resolve(root, "src/diagnostics"),
    },
  },
});
