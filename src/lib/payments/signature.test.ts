import { describe, expect, it } from "vitest";
import {
  checkoutSignature,
  signaturesMatch,
  verifyCheckoutSignature,
  verifyWebhookSignature,
  webhookSignature,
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

// Computed outside this code base:
//   printf '%s' '{"event":"payment.captured","payload":{}}' | openssl dgst -sha256 -hmac 'whsec_test_value'
const WEBHOOK = {
  body: '{"event":"payment.captured","payload":{}}',
  // The same JSON with spaces added: a different byte string, a different signature.
  spaced: '{ "event": "payment.captured", "payload": {} }',
  secret: "whsec_test_value",
  signature: "60d1cd144fda5e40ec55bb6d49e63b385dfba142254288919c96e4fa74a547ad",
  spacedSignature:
    "17ed9b63e77e568e97154b17b7ef0620b5827e6625dd0febfbee118dc586a61a",
};

describe("webhookSignature", () => {
  it("is the HMAC-SHA256 hex of the raw body with the webhook secret", () => {
    expect(webhookSignature(WEBHOOK.body, WEBHOOK.secret)).toBe(
      WEBHOOK.signature,
    );
    expect(webhookSignature(WEBHOOK.spaced, WEBHOOK.secret)).toBe(
      WEBHOOK.spacedSignature,
    );
  });
});

describe("verifyWebhookSignature", () => {
  it("accepts the signature of exactly these bytes", () => {
    expect(
      verifyWebhookSignature(WEBHOOK.body, WEBHOOK.signature, WEBHOOK.secret),
    ).toBe(true);
  });

  // The signature covers the raw bytes: JSON that means the same thing but was
  // re-serialised (or reformatted) does not verify, which is why the route reads the raw
  // body before anything parses it.
  it("rejects the same JSON written with other whitespace", () => {
    expect(
      verifyWebhookSignature(WEBHOOK.spaced, WEBHOOK.signature, WEBHOOK.secret),
    ).toBe(false);
    expect(
      verifyWebhookSignature(
        WEBHOOK.body,
        WEBHOOK.spacedSignature,
        WEBHOOK.secret,
      ),
    ).toBe(false);
  });

  it("rejects another secret, a changed body and a changed signature", () => {
    expect(
      verifyWebhookSignature(WEBHOOK.body, WEBHOOK.signature, "other"),
    ).toBe(false);
    expect(
      verifyWebhookSignature(
        `${WEBHOOK.body} `,
        WEBHOOK.signature,
        WEBHOOK.secret,
      ),
    ).toBe(false);
    const flipped = `${WEBHOOK.signature.slice(0, 63)}${WEBHOOK.signature[63] === "0" ? "1" : "0"}`;
    expect(verifyWebhookSignature(WEBHOOK.body, flipped, WEBHOOK.secret)).toBe(
      false,
    );
  });

  it("rejects a missing, wrong-length or upper-case signature without throwing", () => {
    for (const signature of [
      "",
      "abc",
      WEBHOOK.signature.slice(1),
      `${WEBHOOK.signature}0`,
      WEBHOOK.signature.toUpperCase(),
    ]) {
      expect(
        verifyWebhookSignature(WEBHOOK.body, signature, WEBHOOK.secret),
      ).toBe(false);
    }
  });

  it("never verifies with an empty secret, even for a signature made with it", () => {
    const forged = webhookSignature(WEBHOOK.body, "");
    expect(verifyWebhookSignature(WEBHOOK.body, forged, "")).toBe(false);
  });
});
