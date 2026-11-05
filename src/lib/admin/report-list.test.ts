import { describe, expect, it } from "vitest";
import { parseReportListParams, reportsHref } from "@/lib/admin/report-list";

describe("parseReportListParams", () => {
  it("shows the open reports on the first page by default", () => {
    expect(parseReportListParams({})).toEqual({ status: "open", page: 1 });
  });

  it("reads a status and a page", () => {
    expect(parseReportListParams({ status: "dismissed", page: "3" })).toEqual({
      status: "dismissed",
      page: 3,
    });
  });

  it("takes the first of a repeated parameter", () => {
    expect(
      parseReportListParams({ status: ["resolved", "open"], page: ["2", "9"] }),
    ).toEqual({ status: "resolved", page: 2 });
  });

  it("falls back instead of failing on anything invalid", () => {
    for (const raw of [
      { status: "all", page: "0" },
      { status: "OPEN", page: "-2" },
      { status: "", page: "1.5" },
      { status: "x; drop", page: "abc" },
      { page: "99999999999999999999" },
    ]) {
      expect(parseReportListParams(raw)).toEqual({ status: "open", page: 1 });
    }
  });
});

describe("reportsHref", () => {
  it("leaves the defaults out", () => {
    expect(reportsHref({})).toBe("/admin/reports");
    expect(reportsHref({ status: "open", page: 1 })).toBe("/admin/reports");
  });

  it("keeps a status and a page past the first", () => {
    expect(reportsHref({ status: "resolved" })).toBe(
      "/admin/reports?status=resolved",
    );
    expect(reportsHref({ status: "dismissed", page: 2 })).toBe(
      "/admin/reports?status=dismissed&page=2",
    );
    expect(reportsHref({ page: 3 })).toBe("/admin/reports?page=3");
  });
});
