import { describe, expect, it } from "vitest";
import { adminNavItems, isActiveAdminPath } from "@/lib/admin/nav";

describe("isActiveAdminPath", () => {
  it("matches the overview only on /admin itself", () => {
    expect(isActiveAdminPath("/admin", "/admin")).toBe(true);
    expect(isActiveAdminPath("/admin", "/admin/questions")).toBe(false);
  });

  it("matches a section on its page and on pages below it", () => {
    expect(isActiveAdminPath("/admin/questions", "/admin/questions")).toBe(
      true,
    );
    expect(isActiveAdminPath("/admin/questions", "/admin/questions/new")).toBe(
      true,
    );
  });

  it("does not match a sibling that shares a prefix", () => {
    expect(isActiveAdminPath("/admin/questions", "/admin/questions-old")).toBe(
      false,
    );
    expect(isActiveAdminPath("/admin/questions", "/admin/subjects")).toBe(
      false,
    );
  });
});

describe("adminNavItems", () => {
  it("has unique hrefs, all under /admin", () => {
    const hrefs = adminNavItems.map((item) => item.href);
    expect(new Set(hrefs).size).toBe(hrefs.length);
    for (const href of hrefs) expect(href).toMatch(/^\/admin(\/|$)/);
  });
});
