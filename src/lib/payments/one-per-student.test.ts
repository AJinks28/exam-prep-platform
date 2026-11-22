import { describe, expect, it } from "vitest";
import {
  ALREADY_BOUGHT_MESSAGE,
  purchaseRefusal,
} from "@/lib/payments/one-per-student";

const once = { one_per_student: true };
const renewable = { one_per_student: false };

describe("purchaseRefusal (DEC-74)", () => {
  it("lets anyone buy a plan that is not bought-once, bought before or not", () => {
    expect(purchaseRefusal(renewable, true)).toBeNull();
    expect(purchaseRefusal(renewable, false)).toBeNull();
    // The check was not even asked, or failed: a renewal still works.
    expect(purchaseRefusal(renewable, null)).toBeNull();
  });

  it("lets a student buy a bought-once plan the first time", () => {
    expect(purchaseRefusal(once, false)).toBeNull();
  });

  it("refuses a bought-once plan that the person already has", () => {
    expect(purchaseRefusal(once, true)).toBe("already-bought");
  });

  it("refuses when the check could not be made: a lost check must not let a repeat through", () => {
    expect(purchaseRefusal(once, null)).toBe("check-failed");
  });

  it("says in the student's words that it can be bought once", () => {
    expect(ALREADY_BOUGHT_MESSAGE).toMatch(/already bought this plan/);
    expect(ALREADY_BOUGHT_MESSAGE).toMatch(/once per student/);
  });
});
