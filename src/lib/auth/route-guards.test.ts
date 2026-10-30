import { describe, expect, it } from "vitest";
import {
  isAuthPage,
  isProtectedPath,
  matchesPrefix,
} from "@/lib/auth/route-guards";

describe("isProtectedPath", () => {
  it.each([
    "/dashboard",
    "/admin",
    "/admin/questions",
    "/admin/questions/upload",
    "/practice/abc",
    "/results/123",
    "/subscribe",
    "/account",
    "/bookmarks",
    "/tests/42",
    "/attempts/9",
  ])("protects %s", (path) => {
    expect(isProtectedPath(path)).toBe(true);
  });

  it.each([
    "/",
    "/login",
    "/register",
    "/reset-password",
    "/forgot-password",
    "/auth/confirm",
    "/auth/signout",
    "/terms",
    "/administrator", // starts with /admin but is a different path
    "/dashboards",
    "/accounting",
  ])("leaves %s public", (path) => {
    expect(isProtectedPath(path)).toBe(false);
  });
});

describe("isAuthPage", () => {
  it("matches the pages a signed-in user is sent away from", () => {
    expect(isAuthPage("/login")).toBe(true);
    expect(isAuthPage("/register")).toBe(true);
    expect(isAuthPage("/forgot-password")).toBe(true);
  });

  it("does not match /reset-password (the recovery link signs the user in first)", () => {
    expect(isAuthPage("/reset-password")).toBe(false);
  });

  it("does not match lookalikes", () => {
    expect(isAuthPage("/login-help")).toBe(false);
    expect(isAuthPage("/")).toBe(false);
  });
});

describe("matchesPrefix", () => {
  it("matches the prefix itself and its children only", () => {
    expect(matchesPrefix("/a", ["/a"])).toBe(true);
    expect(matchesPrefix("/a/b", ["/a"])).toBe(true);
    expect(matchesPrefix("/ab", ["/a"])).toBe(false);
    expect(matchesPrefix("/", ["/a"])).toBe(false);
  });
});
