import { describe, expect, it } from "vitest";
import {
  createOrderSchema,
  parseRazorpayOrder,
  verifyPaymentSchema,
} from "@/lib/payments/schemas";

const PLAN_ID = "3f2b8c1e-5d4a-4c7b-9e1f-0a1b2c3d4e5f";
const SIGNATURE =
  "3a21ce371724a727f3e2d0e4005931d256b2b36a9f952adf4ea24ad2e3eefc82";

describe("createOrderSchema", () => {
  it("takes a plan id and nothing else", () => {
    expect(createOrderSchema.parse({ planId: PLAN_ID })).toEqual({
      planId: PLAN_ID,
    });
  });

  it("drops an amount, currency or duration the browser adds (AC-PAY-05)", () => {
    const parsed = createOrderSchema.parse({
      planId: PLAN_ID,
      amount: 1,
      amount_paise: 1,
      currency: "USD",
      duration_days: 9999,
      userId: "someone-else",
    });
    expect(parsed).toEqual({ planId: PLAN_ID });
  });

  it("rejects a missing, empty or malformed plan id", () => {
    for (const body of [
      {},
      { planId: "" },
      { planId: "not-a-uuid" },
      { planId: 7 },
      { planId: null },
      { planId: [PLAN_ID] },
    ]) {
      expect(createOrderSchema.safeParse(body).success).toBe(false);
    }
  });

  it("rejects a body that is not an object", () => {
    for (const body of [null, undefined, "x", 3, [PLAN_ID]]) {
      expect(createOrderSchema.safeParse(body).success).toBe(false);
    }
  });
});

describe("verifyPaymentSchema", () => {
  const valid = {
    razorpay_order_id: "order_Abc123xyz",
    razorpay_payment_id: "pay_Def456uvw",
    razorpay_signature: SIGNATURE,
  };

  it("accepts what Checkout returns", () => {
    expect(verifyPaymentSchema.parse(valid)).toEqual(valid);
  });

  it("rejects a missing or empty field", () => {
    for (const key of Object.keys(valid)) {
      expect(
        verifyPaymentSchema.safeParse({ ...valid, [key]: "" }).success,
      ).toBe(false);
      const without: Partial<typeof valid> = { ...valid };
      delete without[key as keyof typeof valid];
      expect(verifyPaymentSchema.safeParse(without).success).toBe(false);
    }
  });

  it("rejects an id with a pipe: it would move between the two signed ids", () => {
    expect(
      verifyPaymentSchema.safeParse({
        ...valid,
        razorpay_order_id: "order_a|pay_b",
      }).success,
    ).toBe(false);
    expect(
      verifyPaymentSchema.safeParse({
        ...valid,
        razorpay_payment_id: "pay_b|c",
      }).success,
    ).toBe(false);
  });

  it("rejects ids with spaces, line breaks, quotes or other punctuation", () => {
    for (const id of [
      "order 1",
      "order_1\n",
      "order'1",
      "order-1",
      "order_1;",
    ]) {
      expect(
        verifyPaymentSchema.safeParse({ ...valid, razorpay_order_id: id })
          .success,
      ).toBe(false);
    }
  });

  it("rejects ids that are very long", () => {
    expect(
      verifyPaymentSchema.safeParse({
        ...valid,
        razorpay_order_id: `order_${"a".repeat(200)}`,
      }).success,
    ).toBe(false);
  });

  it("rejects a signature that is not 64 lower-case hex characters", () => {
    for (const razorpay_signature of [
      SIGNATURE.toUpperCase(),
      SIGNATURE.slice(1),
      `${SIGNATURE}0`,
      "g".repeat(64),
      "",
    ]) {
      expect(
        verifyPaymentSchema.safeParse({ ...valid, razorpay_signature }).success,
      ).toBe(false);
    }
  });

  it("rejects values that are not text", () => {
    expect(
      verifyPaymentSchema.safeParse({ ...valid, razorpay_order_id: 5 }).success,
    ).toBe(false);
    expect(
      verifyPaymentSchema.safeParse({ ...valid, razorpay_signature: null })
        .success,
    ).toBe(false);
  });
});

describe("parseRazorpayOrder", () => {
  const order = { id: "order_Abc123", amount: 29900, currency: "INR" };

  it("accepts an order that matches what was asked for", () => {
    expect(
      parseRazorpayOrder(
        { ...order, status: "created", receipt: "r", extra: 1 },
        29900,
      ),
    ).toEqual({ id: "order_Abc123" });
  });

  it("refuses an order for another amount or currency", () => {
    expect(parseRazorpayOrder({ ...order, amount: 100 }, 29900)).toBeNull();
    expect(parseRazorpayOrder({ ...order, currency: "USD" }, 29900)).toBeNull();
  });

  it("refuses a response without a usable order id", () => {
    expect(parseRazorpayOrder({ ...order, id: "" }, 29900)).toBeNull();
    expect(parseRazorpayOrder({ ...order, id: "has|pipe" }, 29900)).toBeNull();
    expect(
      parseRazorpayOrder({ amount: 29900, currency: "INR" }, 29900),
    ).toBeNull();
  });

  it("refuses anything that is not an order", () => {
    for (const body of [
      null,
      undefined,
      "x",
      3,
      [],
      { error: { code: "BAD" } },
    ]) {
      expect(parseRazorpayOrder(body, 29900)).toBeNull();
    }
  });
});
