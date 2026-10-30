import { describe, expect, it } from "vitest";
import { safeNextPath } from "@/lib/auth/redirect";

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

  it.each([
    "https://evil.com",
    "//evil.com",
    "/\\evil.com",
    "/\\/evil.com",
    "javascript:alert(1)",
    "dashboard",
    "/\t/evil.com",
    // Dot segments resolve to "//evil.com", a protocol-relative URL (bug fixed
    // in 3c8e83c).
    "/.//evil.com",
    "/a/..//evil.com",
    "/./\\evil.com",
    "/a/../\\evil.com",
    "/..//evil.com",
  ])("rejects %j", (input) => {
    expect(safeNextPath(input)).toBe("/dashboard");
  });
});
