import { z } from "zod";

// Input and response shapes for the payment routes (section 12). Pure.

// Razorpay ids are letters, digits and underscores ("order_Abc123", "pay_Def456"). The
// checkout signature signs "order_id|payment_id" with an unescaped pipe, so an id that
// contains one could move it between the two ids: nothing but these characters is let
// through to the signature check (signature.test.ts shows the hazard).
export const razorpayId = z
  .string()
  .regex(/^[A-Za-z0-9_]{1,64}$/, "Not a valid id.");

// What the browser may tell the server about a purchase: which plan. Never an amount, a
// currency, a duration or a user (AC-PAY-05): the plan is read from the database and the
// user is the session's. Unknown keys are dropped.
export const createOrderSchema = z.object({ planId: z.uuid() });

// What Razorpay Checkout hands back after a payment.
export const verifyPaymentSchema = z.object({
  razorpay_order_id: razorpayId,
  razorpay_payment_id: razorpayId,
  razorpay_signature: z
    .string()
    .regex(/^[0-9a-f]{64}$/, "Not a valid signature."),
});

const razorpayOrderSchema = z.object({
  id: razorpayId,
  amount: z.number().int(),
  currency: z.string(),
});

// The response of POST /v1/orders, accepted only if it is an order for exactly what was
// asked for (a response for another amount or currency is never used). Returns the order
// id, or null.
export function parseRazorpayOrder(
  body: unknown,
  expectedAmountPaise: number,
): { id: string } | null {
  const parsed = razorpayOrderSchema.safeParse(body);
  if (!parsed.success) return null;
  const { id, amount, currency } = parsed.data;
  if (amount !== expectedAmountPaise || currency !== "INR") return null;
  return { id };
}
