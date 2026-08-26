import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { App } from "@/components/App";
import {
  resetDbForTests,
  setDbFactory,
  CircleDropDB,
} from "@/storage/db";
import { clearAllSnapshots } from "@/storage/snapshotRepository";
import { detectActiveAccount } from "@/scanner/activeAccount";
import { newId } from "@/storage/snapshotRepository";

vi.mock("@/scanner/activeAccount", async () => {
  const actual = await vi.importActual("@/scanner/activeAccount");
  return {
    ...actual,
    detectActiveAccount: vi.fn(),
    assertOwnProfile: vi.fn(),
  };
});

function setupDomForApp(): void {
  document.head.innerHTML = "";
  document.body.innerHTML = "";
  const meta = document.createElement("meta");
  meta.setAttribute("property", "og:username");
  meta.setAttribute("content", "jane.doe");
  document.head.appendChild(meta);
  Object.defineProperty(document, "cookie", {
    configurable: true,
    get: () => "ds_user_id=9999;",
  });
}

describe("App", () => {
  beforeEach(async () => {
    setDbFactory(() => new CircleDropDB(`test-${newId("db")}`));
    await clearAllSnapshots();
    setupDomForApp();
    vi.mocked(detectActiveAccount).mockReturnValue({
      username: "jane.doe",
      dsUserId: "9999",
      userId: "9999",
    });
  });

  afterEach(() => {
    resetDbForTests();
    vi.restoreAllMocks();
  });

  it("renders the launcher when closed", async () => {
    render(<App />);
    const launcher = screen.getByRole("button", { name: /open circledrop/i });
    expect(launcher).toBeInTheDocument();
  });

  it("opens the panel and shows overview", async () => {
    render(<App />);
    const launcher = await screen.findByRole("button", { name: /open circledrop/i });
    launcher.click();
    await waitFor(() => {
      expect(screen.getByRole("dialog")).toBeInTheDocument();
    });
    expect(screen.getByText(/save your follower list/i)).toBeInTheDocument();
  });
});
