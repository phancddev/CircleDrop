import { describe, expect, it } from "vitest";
import {
  normalizeUsername,
  usernameFromProfileUrl,
  isValidUsername,
  profileUrlFor,
} from "@/domain/normalize";

describe("normalizeUsername", () => {
  it.each([
    ["@John.Doe", "john.doe"],
    ["John.Doe", "john.doe"],
    ["  John.Doe  ", "john.doe"],
    ["JOHN@DOE", "john@doe"],
    ["@", ""],
    ["", ""],
    ["john.doe/", "john.doe"],
    ["JOHN.DOE/", "john.doe"],
  ])("normalizes %s -> %s", (input, expected) => {
    expect(normalizeUsername(input)).toBe(expected);
  });

  it("returns empty string for nullish", () => {
    expect(normalizeUsername(null)).toBe("");
    expect(normalizeUsername(undefined)).toBe("");
  });
});

describe("usernameFromProfileUrl", () => {
  it.each([
    ["https://www.instagram.com/john.doe/", "john.doe"],
    ["/john.doe", "john.doe"],
    ["/john.doe/?hl=en", "john.doe"],
    ["https://www.instagram.com/reel/abc123/", ""],
    ["https://www.instagram.com/explore/", ""],
    ["https://www.instagram.com/john.doe/reels/", "john.doe"],
    ["not a url at all", ""],
    ["https://www.instagram.com/", ""],
    ["https://www.instagram.com/p/Cabc/", ""],
    ["https://www.instagram.com/stories/highlights/", ""],
  ])("extracts username from %s -> %s", (input, expected) => {
    expect(usernameFromProfileUrl(input)).toBe(expected);
  });
});

describe("isValidUsername", () => {
  it.each([
    ["john.doe", true],
    ["jane_smith", true],
    ["abc-123", false],
    ["a", true],
    ["a".repeat(31), false],
    ["a".repeat(30), true],
  ])("isValidUsername(%s) -> %s", (input, expected) => {
    expect(isValidUsername(input)).toBe(expected);
  });
});

describe("profileUrlFor", () => {
  it("builds canonical URL", () => {
    expect(profileUrlFor("John.Doe")).toBe("https://www.instagram.com/john.doe/");
  });
  it("strips leading @", () => {
    expect(profileUrlFor("@kanyewest")).toBe("https://www.instagram.com/kanyewest/");
  });
});
