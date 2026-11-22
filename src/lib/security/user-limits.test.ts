import { describe, expect, it } from "vitest";
import { createUserLimits, USER_LIMITS } from "@/lib/security/user-limits";

function setup() {
  let t = 9_000_000;
  return {
    limits: createUserLimits(() => t),
    advance: (ms: number) => void (t += ms),
  };
}

describe("per-student limits", () => {
  it("allows 10 payment starts per 10 minutes per student and refuses the 11th", () => {
    const { limits, advance } = setup();
    expect(USER_LIMITS.createOrder.limit).toBe(10);
    for (let i = 0; i < 10; i += 1)
      expect(limits.createOrderAllowed("u1")).toBe(true);
    expect(limits.createOrderAllowed("u1")).toBe(false);
    expect(limits.createOrderAllowed("u2")).toBe(true);
    advance(USER_LIMITS.createOrder.windowMs);
    expect(limits.createOrderAllowed("u1")).toBe(true);
  });

  it("allows 30 reports per hour per student and refuses the 31st", () => {
    const { limits, advance } = setup();
    expect(USER_LIMITS.report.limit).toBe(30);
    for (let i = 0; i < 30; i += 1)
      expect(limits.reportAllowed("u1")).toBe(true);
    expect(limits.reportAllowed("u1")).toBe(false);
    expect(limits.reportAllowed("u2")).toBe(true);
    advance(USER_LIMITS.report.windowMs);
    expect(limits.reportAllowed("u1")).toBe(true);
  });

  it("counts payments and reports separately", () => {
    const { limits } = setup();
    for (let i = 0; i < 10; i += 1) limits.createOrderAllowed("u1");
    expect(limits.createOrderAllowed("u1")).toBe(false);
    expect(limits.reportAllowed("u1")).toBe(true);
  });

  it("allows 20 downloads of student data per hour per admin and refuses the 21st", () => {
    const { limits, advance } = setup();
    expect(USER_LIMITS.studentExport.limit).toBe(20);
    expect(USER_LIMITS.studentExport.windowMs).toBe(60 * 60 * 1000);
    for (let i = 0; i < 20; i += 1)
      expect(limits.studentExportAllowed("a1")).toBe(true);
    expect(limits.studentExportAllowed("a1")).toBe(false);
    expect(limits.studentExportAllowed("a2")).toBe(true);
    advance(USER_LIMITS.studentExport.windowMs);
    expect(limits.studentExportAllowed("a1")).toBe(true);
  });
});
