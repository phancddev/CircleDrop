import { describe, expect, it } from "vitest";
import {
  collectFromSource,
  extractProfile,
  extractProfileFromDataset,
} from "@/scanner/usernameCollector";

function makeAnchor(href: string): HTMLAnchorElement {
  const a = document.createElement("a");
  a.setAttribute("href", href);
  return a;
}

function makeItemWithDataset(username: string): HTMLElement {
  const el = document.createElement("div");
  el.dataset.username = username;
  return el;
}

describe("usernameCollector", () => {
  it("extracts profile from href with trailing slash", () => {
    const a = makeAnchor("/john.doe/");
    const profile = extractProfile(a);
    expect(profile).toEqual({ username: "john.doe", href: "/john.doe/" });
  });

  it("ignores non-profile anchors", () => {
    expect(extractProfile(makeAnchor("/explore/"))).toBeNull();
    expect(extractProfile(makeAnchor("/p/Cabc/"))).toBeNull();
    expect(extractProfile(makeAnchor("/"))).toBeNull();
    expect(extractProfile(makeAnchor(""))).toBeNull();
  });

  it("uppercases are normalized to lowercase", () => {
    const a = makeAnchor("/Jane.Doe");
    const profile = extractProfile(a);
    expect(profile?.username).toBe("jane.doe");
  });

  it("collects from DOM via collectFromSource", () => {
    const root = document.createElement("div");
    root.append(
      makeAnchor("/a/"),
      makeAnchor("/b/"),
      makeAnchor("/explore/"), // ignored
      makeAnchor("/stories/x/"), // ignored
    );
    const collected = Array.from(collectFromSource({ root })).map((p) => p.username);
    expect(collected.sort()).toEqual(["a", "b"]);
  });

  it("extracts from dataset fallback", () => {
    const item = makeItemWithDataset("realUser");
    const profile = extractProfileFromDataset(item);
    expect(profile).toEqual({ username: "realuser", href: "/realuser/" });
  });

  it("ignores dataset values that are not valid usernames", () => {
    const item = makeItemWithDataset("real user");
    expect(extractProfileFromDataset(item)).toBeNull();
  });
});
