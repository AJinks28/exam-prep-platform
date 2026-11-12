import { NextResponse } from "next/server";
import { webhookSecret } from "@/lib/payments/razorpay";
import { verifyWebhookSignature } from "@/lib/payments/signature";
import {
  actedOnEventName,
  declaredTooLarge,
  parseEventId,
  readTextCapped,
  routeWebhookEvent,
  webhookOutcome,
} from "@/lib/payments/webhook";
import { createAdminClient } from "@/lib/supabase/admin";

// Step 6 of section 12: Razorpay tells us about a payment, in case the browser closed
// before the verify call. This is the one public endpoint of the payment flow (no
// session): its only authentication is the signature, checked in constant time on the
// RAW body before anything parses it. Then one SQL function records the event and acts on
// it in one transaction (activate_payment or record_payment_failure), so a repeat is
// harmless and a failure is retried by Razorpay.

const answer = (status: number, body: Record<string, unknown>) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  try {
    const secret = webhookSecret();
    if (!secret) {
      console.error("[payments:webhook] webhook secret not configured");
      return answer(503, { error: "Not available." });
    }

    // The signature is the only authentication, and it can only be checked once the body
    // is read: cap the size first, by the header and again while reading (a chunked body
    // has no header).
    if (declaredTooLarge(request.headers.get("content-length"))) {
      return answer(413, { error: "Too large." });
    }
    // The raw text, before anything parses it: the signature covers these exact bytes.
    const read = await readTextCapped(request);
    if (!read.ok) return answer(413, { error: "Too large." });
    const raw = read.text;

    const signature = request.headers.get("x-razorpay-signature") ?? "";
    if (!verifyWebhookSignature(raw, signature, secret)) {
      // No detail: not which part was wrong.
      console.error("[payments:webhook] signature rejected");
      return answer(400, { error: "Invalid." });
    }

    const eventId = parseEventId(request.headers.get("x-razorpay-event-id"));
    if (!eventId) return answer(400, { error: "Invalid." });
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return answer(400, { error: "Invalid." });
    }

    const action = routeWebhookEvent(body);
    if (action.kind === "ignore") {
      // Not an event we act on, or one whose payload we could not use. For the three
      // events that change an order the second would be a student who paid and has no
      // plan, so it is logged (the event name only) for a person to look at.
      const name = actedOnEventName(body);
      if (name) console.error("[payments:webhook:ignored]", name);
      // Not "ignored": that word is the SQL function's answer for an order it left alone.
      return answer(200, { status: "not_handled" });
    }

    const admin = createAdminClient();
    const { data, error } =
      action.kind === "activate"
        ? await admin.rpc("activate_payment", {
            p_order_id: action.orderId,
            p_payment_id: action.paymentId,
            p_amount_paise: action.amountPaise,
            p_currency: action.currency,
            p_event_id: eventId,
            p_event_type: action.eventType,
            p_payload: action.record,
          })
        : await admin.rpc("record_payment_failure", {
            p_order_id: action.orderId,
            p_event_id: eventId,
            p_event_type: "payment.failed",
            p_payload: action.record,
          });
    if (error) {
      // The function rolled the event back with everything else: Razorpay's retry is
      // processed, not dropped as a duplicate.
      console.error("[payments:webhook:db]", error.code ?? "unknown");
      return answer(500, { error: "Try again." });
    }

    const outcome = webhookOutcome(data);
    if (outcome.attention) {
      // A person should look: the result only, never ids or amounts.
      console.error("[payments:webhook:attention]", outcome.result);
    }
    return answer(outcome.status, { status: outcome.result });
  } catch (e) {
    console.error(
      "[payments:webhook]",
      e instanceof Error ? e.name : "unknown",
    );
    return answer(500, { error: "Try again." });
  }
}
