import { describe, expect, it, beforeEach } from "vitest";
import {
  detectActiveAccount,
  resolveActiveAccount,
  parseCurrentAccountResponse,
  assertOwnProfile,
  toAccountKey,
} from "@/scanner/activeAccount";
import { ScannerError } from "@/scanner/scannerErrors";

function setupDom(options: {
  ogUsername?: string;
  navHref?: string;
  cookie?: string;
  ownProfileMarker?: boolean;
}): Document {
  document.head.innerHTML = "";
  document.body.innerHTML = "";
  if (options.ogUsername !== undefined) {
    const meta = document.createElement("meta");
    meta.setAttribute("property", "og:username");
    meta.setAttribute("content", options.ogUsername);
    document.head.appendChild(meta);
  }
  if (options.navHref !== undefined) {
    const nav = document.createElement("nav");
    const a = document.createElement("a");
    a.setAttribute("role", "link");
    a.setAttribute("href", options.navHref);
    a.setAttribute("aria-label", "Profile");
    nav.appendChild(a);
    document.body.appendChild(nav);
  }
  if (options.ownProfileMarker) {
    const edit = document.createElement("a");
    edit.href = "/accounts/edit/";
    edit.textContent = "Edit profile";
    document.body.appendChild(edit);
  }
  Object.defineProperty(document, "cookie", {
    configurable: true,
    get: () => options.cookie ?? "",
  });
  return document;
}

describe("detectActiveAccount", () => {
  beforeEach(() => {
    document.head.innerHTML = "";
    document.body.innerHTML = "";
  });

  it("prefers the nav avatar link when present", () => {
    const doc = setupDom({ navHref: "/jane.doe/" });
    const account = detectActiveAccount(doc);
    expect(account?.username).toBe("jane.doe");
  });

  it("falls back to og:username meta", () => {
    const doc = setupDom({ ogUsername: "meta_user", ownProfileMarker: true });
    const account = detectActiveAccount(doc);
    expect(account?.username).toBe("meta_user");
  });

  it("reads ds_user_id from cookie in-memory only", () => {
    const doc = setupDom({ navHref: "/signed_in_user/", cookie: "ds_user_id=1234567890;" });
    const account = detectActiveAccount(doc);
    expect(account?.username).toBe("signed_in_user");
    expect(account?.dsUserId).toBe("1234567890");
  });

  it("returns null when nothing matches", () => {
    const doc = setupDom({});
    expect(detectActiveAccount(doc)).toBeNull();
  });

  it("does not mistake Instagram's language nav link for the account", () => {
    const doc = setupDom({ navHref: "/language/", cookie: "ds_user_id=1234567890;" });
    expect(detectActiveAccount(doc)).toBeNull();
  });

  it("finds the viewer paired with ds_user_id in embedded page data", () => {
    const doc = setupDom({ cookie: "ds_user_id=1234567890;" });
    const script = document.createElement("script");
    script.type = "application/json";
    script.textContent =
      '{"viewer":{"id":"1234567890","profile_pic_url":"x","username":"real.viewer"}}';
    doc.body.appendChild(script);
    expect(detectActiveAccount(doc)).toEqual({
      username: "real.viewer",
      dsUserId: "1234567890",
      userId: "1234567890",
    });
  });

  it("resolves the current account from Instagram when the profile DOM is absent", async () => {
    const doc = setupDom({ cookie: "ds_user_id=1234567890;" });
    const fetchMock = async () =>
      new Response(
        JSON.stringify({ user: { pk: "1234567890", username: "resolved.viewer" } }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    await expect(resolveActiveAccount(doc, fetchMock as typeof globalThis.fetch)).resolves.toEqual({
      username: "resolved.viewer",
      dsUserId: "1234567890",
      userId: "1234567890",
    });
  });
});

describe("parseCurrentAccountResponse", () => {
  it("supports edit form responses", () => {
    expect(
      parseCurrentAccountResponse({ form_data: { username: "Form.User" } }, "42"),
    ).toEqual({
      username: "form.user",
      dsUserId: "42",
      userId: "42",
    });
  });
});

describe("assertOwnProfile", () => {
  it("accepts the current account", () => {
    const doc = setupDom({ ogUsername: "jane.doe", ownProfileMarker: true });
    expect(() => assertOwnProfile({ username: "jane.doe" }, doc)).not.toThrow();
  });

  it("rejects a different profile", () => {
    const doc = setupDom({ ogUsername: "someone_else", ownProfileMarker: true });
    try {
      assertOwnProfile({ username: "jane.doe" }, doc);
      throw new Error("should have thrown");
    } catch (err) {
      expect(err).toBeInstanceOf(ScannerError);
      expect((err as ScannerError).code).toBe("wrong-profile");
    }
  });
});

describe("toAccountKey", () => {
  it("prefers numeric userId when present", () => {
    const account = toAccountKey({ username: "jane.doe", userId: "111" });
    expect(account.key).toBe("111");
  });
  it("falls back to dsUserId then username", () => {
    expect(toAccountKey({ username: "jane.doe", dsUserId: "222" }).key).toBe("222");
    expect(toAccountKey({ username: "jane.doe" }).key).toBe("jane.doe");
  });
});
