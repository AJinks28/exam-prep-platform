import { NextResponse } from "next/server";
import { getApiUser } from "@/lib/auth/require-user";
import {
  activationResponse,
  readJsonBody,
  type JsonAnswer,
} from "@/lib/payments/http";
import { razorpayConfig } from "@/lib/payments/razorpay";
import { verifyPaymentSchema } from "@/lib/payments/schemas";
import { verifyCheckoutSignature } from "@/lib/payments/signature";
import { createAdminClient } from "@/lib/supabase/admin";

// Steps 4 and 5 of section 12: Checkout reports a payment; the server checks the
// signature and activates the plan. The order must be this student's, the signature must
// match (constant time), and nothing the browser says about money is used: activation is
// one idempotent SQL function that knows the plan and the price. The webhook may get
// there first; the answer is the same either way.

const reply = ({ status, body }: JsonAnswer) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  try {
    const user = await getApiUser();
    if (!user) {
      return reply({
        status: 401,
        body: { error: "Please log in again to continue." },
      });
    }
    if (user.role !== "student") {
      return reply({
        status: 403,
        body: { error: "Admin accounts do not buy plans." },
      });
    }

    const config = razorpayConfig();
    if (!config) {
      return reply({
        status: 503,
        body: { error: "Payments are not available right now." },
      });
    }

    const read = await readJsonBody(request);
    if (!read.ok) return reply(read.answer);
    const input = verifyPaymentSchema.safeParse(read.body);
    if (!input.success) {
      return reply({
        status: 400,
        body: { error: "The payment details are not valid." },
      });
    }
    const {
      razorpay_order_id: orderId,
      razorpay_payment_id: paymentId,
      razorpay_signature: signature,
    } = input.data;

    // Ownership first: another student's order id, or one we never made, is "not found"
    // before anything else is checked. The admin client bypasses RLS, so the user id
    // is named here.
    const admin = createAdminClient();
    const { data: payment, error: lookupError } = await admin
      .from("payments")
      .select("id")
      .eq("razorpay_order_id", orderId)
      .eq("user_id", user.id)
      .maybeSingle();
    if (lookupError) {
      console.error("[payments:verify:lookup]", lookupError.code ?? "unknown");
      return reply(activationResponse(null));
    }
    if (!payment) {
      return reply({ status: 404, body: { error: "Payment not found." } });
    }

    // A wrong signature changes nothing (AC-PAY-04).
    if (
      !verifyCheckoutSignature(
        { orderId, paymentId, signature },
        config.keySecret,
      )
    ) {
      console.error("[payments:verify] signature rejected");
      return reply({
        status: 400,
        body: { error: "The payment could not be verified." },
      });
    }

    const { data, error } = await admin.rpc("activate_payment", {
      p_order_id: orderId,
      p_payment_id: paymentId,
    });
    if (error) {
      console.error("[payments:verify:activate]", error.code ?? "unknown");
      return reply(activationResponse(null));
    }
    return reply(activationResponse(data));
  } catch (e) {
    console.error("[payments:verify]", e instanceof Error ? e.name : "unknown");
    return reply(activationResponse(null));
  }
}
