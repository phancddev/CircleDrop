import { test, expect, chromium, type BrowserContext, type Page } from "@playwright/test";
import { existsSync } from "node:fs";
import path from "node:path";
import os from "node:os";
import { mkdtemp, rm } from "node:fs/promises";
import { PROFILE_PAGE_DOM } from "../fixtures/instagram-dom/dialogs";

/**
 * Smoke test against a static page mock to confirm the content script
 * mounts, the launcher is keyboard-reachable, and the panel opens with
 * expected copy. This intentionally does NOT depend on a live
 * Instagram session.
 */
async function launchExtension(): Promise<{ context: BrowserContext; page: Page; userDataDir: string }> {
  const extensionPath = path.resolve(".output/chrome-mv3");
  if (!existsSync(path.join(extensionPath, "manifest.json"))) {
    throw new Error("Missing .output/chrome-mv3. Run `npm run build` before the e2e test.");
  }
  const userDataDir = await mkdtemp(path.join(os.tmpdir(), "circledrop-e2e-"));
  const context = await chromium.launchPersistentContext(userDataDir, {
    // channel "chromium" is Chrome for Testing: its new headless mode is the
    // only headless that loads MV3 extensions. The bundled headless shell
    // silently drops --load-extension.
    channel: "chromium",
    headless: Boolean(process.env.CI),
    args: [
      `--disable-extensions-except=${extensionPath}`,
      `--load-extension=${extensionPath}`,
    ],
  });
  await context.route("https://www.instagram.com/**", async (route) => {
    await route.fulfill({
      contentType: "text/html",
      body: `
    <!DOCTYPE html>
    <html>
      <head>
        <title>Instagram (mock)</title>
        <meta property="og:username" content="jane.doe" />
      </head>
      <body>
        ${PROFILE_PAGE_DOM}
        <script>
          document.cookie = "ds_user_id=9999;";
        </script>
      </body>
    </html>`,
    });
  });
  const pages = context.pages();
  const page = pages[0] ?? (await context.newPage());
  await page.goto("https://www.instagram.com/jane.doe/");
  return { context, page, userDataDir };
}

test("real extension injects launcher and opens panel", async () => {
  const { context, page, userDataDir } = await launchExtension();
  const launcher = page.locator("#circledrop-root").locator("button[aria-label='Open CircleDrop']");
  await expect(launcher).toBeVisible();
  await launcher.focus();
  await expect(launcher).toBeFocused();
  await launcher.click();
  const panel = page.locator("#circledrop-root").locator("[role='dialog']");
  await expect(panel).toBeVisible();
  await expect(panel).toContainText("CircleDrop");
  await expect(panel).toContainText("Sign in to Instagram");
  await expect(panel).toContainText("Open Instagram login");
  await expect(panel.getByRole("navigation", { name: "CircleDrop" }).getByRole("button", { name: /^Scan$/ })).toBeVisible();
  await expect(panel.getByRole("navigation", { name: "CircleDrop" }).getByRole("button", { name: /Unfollowed/ })).toBeVisible();
  await expect(panel.getByRole("navigation", { name: "CircleDrop" }).getByRole("button", { name: /History/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await context.close();
  await rm(userDataDir, { recursive: true, force: true });
});
