import { createHmac, timingSafeEqual } from "node:crypto";

// Razorpay signatures (section 12). Pure: the secret is passed in, nothing is read from
// the environment here.

// What Razorpay Checkout signs after a payment: HMAC-SHA256 (hex) of "order_id|payment_id"
// with the API key secret.
export function checkoutSignature(
  orderId: string,
  paymentId: string,
  secret: string,
): string {
  return createHmac("sha256", secret)
    .update(`${orderId}|${paymentId}`)
    .digest("hex");
}

// Constant-time text comparison. timingSafeEqual throws on buffers of different lengths,
// so a length mismatch is answered first (the length of a hex signature is not a secret).
export function signaturesMatch(expected: string, given: string): boolean {
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(given, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

// An empty secret would make every signature forgeable, so it never verifies.
export function verifyCheckoutSignature(
  input: { orderId: string; paymentId: string; signature: string },
  secret: string,
): boolean {
  if (secret === "") return false;
  return signaturesMatch(
    checkoutSignature(input.orderId, input.paymentId, secret),
    input.signature,
  );
}
