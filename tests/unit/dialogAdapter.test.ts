import { describe, expect, it, beforeEach } from "vitest";
import { InstagramDomDialogAdapter, driveDomScan } from "@/scanner/dialogAdapter";
import { ScannerError } from "@/scanner/scannerErrors";

function makeDialogWithRows(usernames: string[]): HTMLElement {
  const dialog = document.createElement("div");
  dialog.setAttribute("role", "dialog");
  const scroll = document.createElement("div");
  for (const u of usernames) {
    const a = document.createElement("a");
    a.setAttribute("href", `/${u}/`);
    scroll.appendChild(a);
  }
  Object.defineProperty(scroll, "scrollHeight", { configurable: true, value: 2000 });
  Object.defineProperty(scroll, "clientHeight", { configurable: true, value: 400 });
  Object.defineProperty(scroll, "scrollTop", {
    configurable: true,
    get: () => 0,
    set: () => undefined,
  });
  dialog.appendChild(scroll);
  document.body.appendChild(dialog);
  return dialog;
}

function makeProfilePage(relationLinkText: string): void {
  document.body.innerHTML = "";
  const header = document.createElement("header");
  const link = document.createElement("a");
  link.setAttribute("href", `/${relationLinkText.toLowerCase()}/`);
  link.textContent = relationLinkText;
  header.appendChild(link);
  document.body.appendChild(header);
}

describe("InstagramDomDialogAdapter", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  it("throws when the relation link is missing", async () => {
    makeProfilePage("profile");
    const adapter = new InstagramDomDialogAdapter("followers", {
      awaiter: async () => undefined,
    });
    await expect(adapter.openDialog()).rejects.toBeInstanceOf(ScannerError);
  });

  it("opens dialog and reads usernames", async () => {
    makeProfilePage("followers");
    const dialog = makeDialogWithRows(["alpha", "beta", "gamma"]);
    expect(dialog.querySelectorAll("a[href]").length).toBe(3);

    const adapter = new InstagramDomDialogAdapter("followers", {
      awaiter: async () => undefined,
    });
    const handle = await adapter.openDialog();
    const profiles = Array.from(handle.readVisibleProfiles()).map((p) => p.username);
    expect(profiles.sort()).toEqual(["alpha", "beta", "gamma"]);
    await handle.close();
  });

  it("finds Instagram's current count-based profile relation href", async () => {
    document.body.innerHTML = "";
    const link = document.createElement("a");
    link.href = "/jane.doe/followers/";
    link.innerHTML = "<span>1,234</span> followers";
    document.body.appendChild(link);
    makeDialogWithRows(["alpha"]);

    const adapter = new InstagramDomDialogAdapter("followers", {
      awaiter: async () => undefined,
    });
    const handle = await adapter.openDialog();
    expect(Array.from(handle.readVisibleProfiles()).map((p) => p.username)).toContain("alpha");
  });

  it("supports a count-based button while the SPA has no relation href", async () => {
    document.body.innerHTML = "";
    const button = document.createElement("button");
    button.setAttribute("aria-label", "321 followers");
    document.body.appendChild(button);
    makeDialogWithRows(["beta"]);

    const adapter = new InstagramDomDialogAdapter("followers", {
      awaiter: async () => undefined,
    });
    const handle = await adapter.openDialog();
    expect(Array.from(handle.readVisibleProfiles()).map((p) => p.username)).toContain("beta");
  });

  it("driveDomScan returns deduped members and ends naturally when short list fits", async () => {
    makeProfilePage("following");
    const dialog = makeDialogWithRows(["x", "y"]);

    // Simulate scroll container already at end (scrollHeight === clientHeight).
    const scroll = dialog.querySelector("div")!;
    Object.defineProperty(scroll, "scrollHeight", { configurable: true, value: 400 });
    Object.defineProperty(scroll, "clientHeight", { configurable: true, value: 400 });

    const adapter = new InstagramDomDialogAdapter("following", {
      awaiter: async () => undefined,
    });

    const outcome = await driveDomScan({
      adapter,
      signal: new AbortController().signal,
    });
    expect(outcome.endedNaturally).toBe(true);
    expect(outcome.stopReason).toBe("end-of-list");
    expect(outcome.members.map((m) => m.username).sort()).toEqual(["x", "y"]);
  });

  it("driveDomScan stops on challenge text", async () => {
    makeProfilePage("followers");
    const dialog = makeDialogWithRows(["safe"]);
    const scroll = dialog.querySelector("div")!;
    // Inject challenge text inside the container.
    const challenge = document.createElement("div");
    challenge.textContent = "Try again later";
    scroll.appendChild(challenge);
    Object.defineProperty(scroll, "scrollHeight", { configurable: true, value: 4000 });
    Object.defineProperty(scroll, "clientHeight", { configurable: true, value: 400 });

    const adapter = new InstagramDomDialogAdapter("followers", {
      awaiter: async () => undefined,
    });

    const outcome = await driveDomScan({
      adapter,
      signal: new AbortController().signal,
    });
    expect(outcome.stopReason).toBe("challenge");
  });
});
