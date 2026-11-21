import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { getApiUser } from "@/lib/auth/require-user";
import { boughtBySamePerson } from "@/lib/payments/bought-before";
import { readJsonBody, type JsonAnswer } from "@/lib/payments/http";
import {
  ALREADY_BOUGHT_MESSAGE,
  purchaseRefusal,
} from "@/lib/payments/one-per-student";
import {
  createRazorpayOrder,
  PaymentGatewayError,
  razorpayConfig,
} from "@/lib/payments/razorpay";
import { userLimits } from "@/lib/security/user-limits";
import { createOrderSchema } from "@/lib/payments/schemas";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

// Step 2 of section 12: a logged-in student chooses a plan and gets an order to pay.
// The amount is the plan's price read from the database here; the browser sends a plan
// id and nothing else that is used (AC-PAY-05).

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
    // Admins do not buy plans (section 14).
    if (user.role !== "student") {
      return reply({
        status: 403,
        body: { error: "Admin accounts do not buy plans." },
      });
    }

    // Every call counts, valid or not (DEC-71, RISK-26b): each good one makes a real
    // Razorpay order. Checked before the body is read.
    if (!userLimits.createOrderAllowed(user.id)) {
      return reply({
        status: 429,
        body: {
          error: "Too many attempts. Please wait a while and try again.",
        },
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
    const input = createOrderSchema.safeParse(read.body);
    if (!input.success) {
      return reply({ status: 400, body: { error: "Choose a plan." } });
    }

    // The plan, by id, from the database: active plans only (RLS lets everyone read them).
    const supabase = await createClient();
    const { data: plan, error: planError } = await supabase
      .from("plans")
      .select("id, name, price_paise, one_per_student")
      .eq("id", input.data.planId)
      .eq("is_active", true)
      .maybeSingle();
    if (planError) {
      console.error(
        "[payments:create-order:plan]",
        planError.code ?? "unknown",
      );
      return reply({
        status: 500,
        body: { error: "We could not start the payment. Please try again." },
      });
    }
    if (!plan) {
      return reply({
        status: 404,
        body: { error: "That plan is not available." },
      });
    }

    // A plan that can be bought once per person (DEC-74): refused here, before any order is
    // made at Razorpay. If the database cannot be asked the answer is no, not yes.
    const refusal = purchaseRefusal(
      plan,
      plan.one_per_student ? await boughtBySamePerson(user.id, plan.id) : null,
    );
    if (refusal === "already-bought") {
      return reply({ status: 409, body: { error: ALREADY_BOUGHT_MESSAGE } });
    }
    if (refusal === "check-failed") {
      return reply({
        status: 500,
        body: { error: "We could not start the payment. Please try again." },
      });
    }

    // Razorpay first, then our row: if the insert fails the order is orphaned, which is
    // harmless (nobody is told about it and it can never be paid through us). The other
    // way round would leave a row for an order that does not exist. The row id is the
    // receipt, so the two can be matched in the Razorpay dashboard.
    const paymentId = randomUUID();
    const order = await createRazorpayOrder(config, {
      amountPaise: plan.price_paise,
      receipt: paymentId,
    });

    const { error: insertError } = await createAdminClient()
      .from("payments")
      .insert({
        id: paymentId,
        user_id: user.id,
        plan_id: plan.id,
        razorpay_order_id: order.id,
        amount_paise: plan.price_paise,
        currency: "INR",
        status: "created",
      });
    if (insertError) {
      console.error(
        "[payments:create-order:insert]",
        insertError.code ?? "unknown",
      );
      return reply({
        status: 500,
        body: { error: "We could not start the payment. Please try again." },
      });
    }

    return reply({
      status: 200,
      body: {
        orderId: order.id,
        amount: plan.price_paise,
        currency: "INR",
        keyId: config.keyId,
        planName: plan.name,
      },
    });
  } catch (e) {
    if (e instanceof PaymentGatewayError) {
      console.error("[payments:create-order:gateway]", e.message);
      // Razorpay refused the request itself (a key or amount problem): ours to fix, and
      // the same click will fail again.
      if (e.rejected) {
        return reply({
          status: 503,
          body: { error: "Payments are not available right now." },
        });
      }
      return reply({
        status: 502,
        body: {
          error: "We could not reach the payment service. Please try again.",
        },
      });
    }
    console.error(
      "[payments:create-order]",
      e instanceof Error ? e.name : "unknown",
    );
    return reply({
      status: 500,
      body: { error: "We could not start the payment. Please try again." },
    });
  }
}
