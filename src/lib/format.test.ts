import { describe, expect, it } from "vitest";
import { formatDuration, formatRupees } from "@/lib/format";

describe("formatRupees", () => {
  it("shows whole rupees without decimals", () => {
    expect(formatRupees(29900)).toBe("₹299");
    expect(formatRupees(249900)).toBe("₹2,499");
  });

  it("uses Indian digit grouping", () => {
    expect(formatRupees(12345600)).toBe("₹1,23,456");
    expect(formatRupees(10000000)).toBe("₹1,00,000");
  });

  it("shows two decimals when there are paise", () => {
    expect(formatRupees(150)).toBe("₹1.50");
    expect(formatRupees(29905)).toBe("₹299.05");
  });

  it("handles zero", () => {
    expect(formatRupees(0)).toBe("₹0");
  });
});

describe("formatDuration", () => {
  it.each([
    [1, "1 day"],
    [7, "7 days"],
    [30, "1 month"],
    [90, "3 months"],
    [180, "6 months"],
    [365, "1 year"],
    [730, "2 years"],
    [45, "45 days"],
    [400, "400 days"],
  ])("%i days -> %s", (days, expected) => {
    expect(formatDuration(days)).toBe(expected);
  });
});
