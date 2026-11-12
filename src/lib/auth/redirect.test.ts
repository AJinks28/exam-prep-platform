import { describe, expect, it } from "vitest";
import { homePath, safeNextPath } from "@/lib/auth/redirect";

describe("safeNextPath", () => {
  it("keeps same-site relative paths", () => {
    expect(safeNextPath("/practice")).toBe("/practice");
    expect(safeNextPath("/results/123?x=1")).toBe("/results/123?x=1");
    expect(safeNextPath("/admin/questions#top")).toBe("/admin/questions");
  });

  it("resolves harmless dot segments", () => {
    expect(safeNextPath("/a/../b")).toBe("/b");
    expect(safeNextPath("/practice/./x")).toBe("/practice/x");
  });

  it("falls back for empty or missing values", () => {
    expect(safeNextPath(undefined)).toBe("/dashboard");
    expect(safeNextPath(null)).toBe("/dashboard");
    expect(safeNextPath("")).toBe("/dashboard");
  });

  it("uses the given fallback", () => {
    expect(safeNextPath("https://evil.com", "/reset-password")).toBe(
      "/reset-password",
    );
  });

  it("never lands on the /auth action endpoints", () => {
    expect(safeNextPath("/auth/signout")).toBe("/dashboard");
    expect(safeNextPath("/auth/confirm?token_hash=x&type=email")).toBe(
      "/dashboard",
    );
    expect(safeNextPath("/auth")).toBe("/dashboard");
    expect(safeNextPath("/authors")).toBe("/authors");
  });

  it.each([
    "https://evil.com",
    "//evil.com",
    "/\\evil.com",
    "/\\/evil.com",
    "javascript:alert(1)",
    "dashboard",
    "/\t/evil.com",
    // Dot segments resolve to "//evil.com", a protocol-relative URL.
    "/.//evil.com",
    "/a/..//evil.com",
    "/./\\evil.com",
    "/a/../\\evil.com",
    "/..//evil.com",
  ])("rejects %j", (input) => {
    expect(safeNextPath(input)).toBe("/dashboard");
  });
});

describe("homePath", () => {
  it("sends a student to the dashboard and an admin to the console", () => {
    expect(homePath("student")).toBe("/dashboard");
    expect(homePath("admin")).toBe("/admin");
  });

  // What login does with it: a destination the visitor was already heading for wins,
  // and only a missing or unsafe one falls back to the role's home.
  it("is only a fallback: a safe next path still wins, an unsafe one does not", () => {
    expect(safeNextPath("/subscribe", homePath("admin"))).toBe("/subscribe");
    expect(safeNextPath("/admin/tests", homePath("student"))).toBe(
      "/admin/tests",
    );
    expect(safeNextPath(undefined, homePath("admin"))).toBe("/admin");
    expect(safeNextPath("", homePath("admin"))).toBe("/admin");
    expect(safeNextPath("https://evil.example", homePath("admin"))).toBe(
      "/admin",
    );
    expect(safeNextPath("//evil.example", homePath("admin"))).toBe("/admin");
    expect(safeNextPath("/auth/signout", homePath("admin"))).toBe("/admin");
    expect(safeNextPath(null, homePath("student"))).toBe("/dashboard");
  });
});
