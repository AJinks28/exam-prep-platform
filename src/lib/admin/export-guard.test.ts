import { describe, expect, it } from "vitest";
import { isRefusedFetchSite } from "@/lib/admin/export-guard";

describe("isRefusedFetchSite (DEC-75)", () => {
  it.each(["cross-site", "same-site"])("refuses a request from %s", (value) => {
    expect(isRefusedFetchSite(value)).toBe(true);
  });

  it.each(["same-origin", "none"])("allows a request from %s", (value) => {
    expect(isRefusedFetchSite(value)).toBe(false);
  });

  it("allows a client that sends no Sec-Fetch-Site (it still needs the admin's cookie)", () => {
    expect(isRefusedFetchSite(null)).toBe(false);
  });

  it("allows a value it does not know rather than guess", () => {
    expect(isRefusedFetchSite("something-new")).toBe(false);
  });
});
