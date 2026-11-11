import { randomBytes } from "node:crypto";
import { checkoutSignature } from "../../src/lib/payments/signature";
import type { Admin } from "./admin";

function fail(
  what: string,
  error: { code?: string; message?: string } | null,
): never {
  throw new Error(`${what}: ${error?.code ?? error?.message ?? "failed"}`);
}

export type CheckoutKeys = { keyId: string; secret: string };

// The Razorpay values the app server runs with (the same process environment: the suite
// and the app it starts read one .env.local). null when either is missing. A live key is
// never accepted: this suite creates orders and "pays" them, and must only ever touch
// test mode.
export function checkoutKeys(): CheckoutKeys | null {
  const keyId = process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID;
  const secret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !secret) return null;
  if (keyId.startsWith("rzp_live_")) {
    throw new Error(
      "NEXT_PUBLIC_RAZORPAY_KEY_ID is a live key. The browser suite only runs with test-mode keys.",
    );
  }
  return { keyId, secret };
}

// Whether the key looks like one Razorpay issued (rzp_test_...): only then can the app
// create a real order at Razorpay. A made-up key is enough for every test that does not.
export function isRazorpayTestKey(keyId: string): boolean {
  return /^rzp_test_[A-Za-z0-9]{8,}$/.test(keyId);
}

export async function firstPlan(admin: Admin) {
  const { data, error } = await admin
    .from("plans")
    .select("id, name, price_paise, duration_days")
    .eq("is_active", true)
    .order("display_order")
    .limit(1)
    .single();
  if (error) fail("finding a plan (run supabase/seed.sql first)", error);
  return data;
}

// An order the way create-order leaves it, without calling Razorpay: the ids are made up
// (letters, digits and underscores, like Razorpay's) and carry the suite's mark.
export async function insertOrder(
  admin: Admin,
  userId: string,
  plan: { id: string; price_paise: number },
  status: "created" | "paid" | "failed" | "refunded" = "created",
) {
  const orderId = `order_e2e_${randomBytes(6).toString("hex")}`;
  const { data, error } = await admin
    .from("payments")
    .insert({
      user_id: userId,
      plan_id: plan.id,
      razorpay_order_id: orderId,
      amount_paise: plan.price_paise,
      status,
    })
    .select("id")
    .single();
  if (error) fail("creating an order", error);
  return { id: data.id, orderId };
}

export const newPaymentId = () => `pay_e2e_${randomBytes(6).toString("hex")}`;

// What Checkout returns after a payment, signed with the key secret as Razorpay does.
export function signedPayment(
  orderId: string,
  secret: string,
  paymentId = newPaymentId(),
) {
  return {
    razorpay_order_id: orderId,
    razorpay_payment_id: paymentId,
    razorpay_signature: checkoutSignature(orderId, paymentId, secret),
  };
}

export async function paymentByOrder(admin: Admin, orderId: string) {
  const { data, error } = await admin
    .from("payments")
    .select(
      "id, user_id, plan_id, status, amount_paise, currency, razorpay_payment_id, paid_at",
    )
    .eq("razorpay_order_id", orderId)
    .maybeSingle();
  if (error) fail("reading an order", error);
  return data;
}

export async function subscriptionsOf(admin: Admin, userId: string) {
  const { data, error } = await admin
    .from("subscriptions")
    .select("id, payment_id, status, starts_at, ends_at, plan_id")
    .eq("user_id", userId)
    .order("ends_at");
  if (error) fail("reading subscriptions", error);
  return data;
}

export async function paymentsOf(admin: Admin, userId: string) {
  const { data, error } = await admin
    .from("payments")
    .select("id, razorpay_order_id, status, amount_paise")
    .eq("user_id", userId);
  if (error) fail("reading payments", error);
  return data;
}

const DAY_MS = 86_400_000;

// An end date within a few minutes of "now plus this many days" (the app and the
// database set it; the computer's clock is only checked to that precision).
export function isAboutDaysFromNow(iso: string, days: number): boolean {
  return Math.abs(Date.parse(iso) - (Date.now() + days * DAY_MS)) < 5 * 60_000;
}
