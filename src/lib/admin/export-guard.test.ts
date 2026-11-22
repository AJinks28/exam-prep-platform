import { describe, expect, it } from "vitest";
import {
  exportFailureAnswer,
  isRefusedFetchSite,
} from "@/lib/admin/export-guard";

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

describe("exportFailureAnswer", () => {
  it("tells the admin to narrow the filters when too many students match", () => {
    const answer = exportFailureAnswer(
      new Error("student export failed: 22023"),
    );
    expect(answer.status).toBe(422);
    expect(answer.text).toMatch(/Narrow the filters/);
  });

  it("is a plain 500 for any other failure, without the error's text", () => {
    for (const error of [
      new Error("student export failed: 57014"),
      new Error("student export has an unexpected shape"),
      "not an error",
      null,
    ]) {
      const answer = exportFailureAnswer(error);
      expect(answer.status).toBe(500);
      expect(answer.text).toBe(
        "The students could not be downloaded. Please try again.",
      );
    }
  });
});
