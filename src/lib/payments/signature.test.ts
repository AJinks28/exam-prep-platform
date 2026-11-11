import { describe, expect, it } from "vitest";
import {
  checkoutSignature,
  signaturesMatch,
  verifyCheckoutSignature,
} from "@/lib/payments/signature";

// Computed outside this code base:
//   printf 'order_E2Eabc123|pay_E2Edef456' | openssl dgst -sha256 -hmac 'test_secret_value'
const VECTOR = {
  orderId: "order_E2Eabc123",
  paymentId: "pay_E2Edef456",
  secret: "test_secret_value",
  signature: "3a21ce371724a727f3e2d0e4005931d256b2b36a9f952adf4ea24ad2e3eefc82",
};

describe("checkoutSignature", () => {
  it("is the HMAC-SHA256 hex of order id, a pipe and payment id", () => {
    expect(
      checkoutSignature(VECTOR.orderId, VECTOR.paymentId, VECTOR.secret),
    ).toBe(VECTOR.signature);
  });

  it("changes with the secret, the order and the payment", () => {
    const base = checkoutSignature(
      VECTOR.orderId,
      VECTOR.paymentId,
      VECTOR.secret,
    );
    expect(
      checkoutSignature(VECTOR.orderId, VECTOR.paymentId, "other"),
    ).not.toBe(base);
    expect(
      checkoutSignature("order_other", VECTOR.paymentId, VECTOR.secret),
    ).not.toBe(base);
    expect(
      checkoutSignature(VECTOR.orderId, "pay_other", VECTOR.secret),
    ).not.toBe(base);
  });

  // The hazard the ids' schema closes (schemas.test.ts): the pipe is not escaped, so these
  // two pairs sign the same text. An id containing "|" must never reach this function.
  it("signs the same text when the pipe moves between the ids", () => {
    expect(checkoutSignature("a|b", "c", "s")).toBe(
      checkoutSignature("a", "b|c", "s"),
    );
  });
});

describe("verifyCheckoutSignature", () => {
  const input = {
    orderId: VECTOR.orderId,
    paymentId: VECTOR.paymentId,
    signature: VECTOR.signature,
  };

  it("accepts the signature Razorpay computes", () => {
    expect(verifyCheckoutSignature(input, VECTOR.secret)).toBe(true);
  });

  it("rejects a signature made with another secret", () => {
    expect(verifyCheckoutSignature(input, "not_the_secret")).toBe(false);
  });

  it("rejects the same signature for another order or payment", () => {
    expect(
      verifyCheckoutSignature(
        { ...input, orderId: "order_other" },
        VECTOR.secret,
      ),
    ).toBe(false);
    expect(
      verifyCheckoutSignature(
        { ...input, paymentId: "pay_other" },
        VECTOR.secret,
      ),
    ).toBe(false);
  });

  it("rejects a one-character change anywhere in the signature", () => {
    for (const at of [0, 31, 63]) {
      const flipped =
        VECTOR.signature.slice(0, at) +
        (VECTOR.signature[at] === "0" ? "1" : "0") +
        VECTOR.signature.slice(at + 1);
      expect(
        verifyCheckoutSignature(
          { ...input, signature: flipped },
          VECTOR.secret,
        ),
      ).toBe(false);
    }
  });

  it("rejects a wrong length without throwing", () => {
    for (const signature of [
      "",
      "abc",
      VECTOR.signature.slice(0, 63),
      `${VECTOR.signature}0`,
    ]) {
      expect(
        verifyCheckoutSignature({ ...input, signature }, VECTOR.secret),
      ).toBe(false);
    }
  });

  it("rejects capital letters (Razorpay sends lower case hex)", () => {
    expect(
      verifyCheckoutSignature(
        { ...input, signature: VECTOR.signature.toUpperCase() },
        VECTOR.secret,
      ),
    ).toBe(false);
  });

  it("rejects when the secret is empty, even for a signature made with it", () => {
    const empty = checkoutSignature(VECTOR.orderId, VECTOR.paymentId, "");
    expect(verifyCheckoutSignature({ ...input, signature: empty }, "")).toBe(
      false,
    );
  });
});

describe("signaturesMatch", () => {
  it("is true only for identical text", () => {
    expect(signaturesMatch("abcd", "abcd")).toBe(true);
    expect(signaturesMatch("abcd", "abce")).toBe(false);
  });

  it("is false for different lengths, not an exception", () => {
    expect(signaturesMatch("abcd", "abc")).toBe(false);
    expect(signaturesMatch("abc", "abcd")).toBe(false);
    expect(signaturesMatch("", "a")).toBe(false);
  });

  it("compares bytes, so a multi-byte character of the same length differs", () => {
    // Same number of characters, different number of bytes.
    expect(signaturesMatch("abc", "abé")).toBe(false);
  });
});
