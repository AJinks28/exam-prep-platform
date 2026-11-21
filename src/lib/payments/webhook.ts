import { z } from "zod";
import { razorpayId } from "@/lib/payments/schemas";

// What a Razorpay webhook delivery means for us (section 12). Pure: the route verifies
// the signature first, parses the body, and hands the result here.

// The webhook is public and its body is read before the signature can be checked, so its
// size is capped first. A real delivery is a few kilobytes.
export const MAX_WEBHOOK_BYTES = 256 * 1024;

// A Content-Length over the limit is refused before reading; a header that is missing or
// not a plain number says nothing (chunked bodies), so the body is also read with a cap.
export function declaredTooLarge(contentLength: string | null): boolean {
  if (contentLength === null || !/^\d{1,15}$/.test(contentLength)) return false;
  return Number(contentLength) > MAX_WEBHOOK_BYTES;
}

// Reads the body as text, but stops at the limit instead of buffering a body that goes on
// (a chunked one has no Content-Length to refuse it by). Decoded like request.text(),
// UTF-8; the signature is checked on this text before anything parses it.
export async function readTextCapped(
  request: Request,
  maxBytes: number = MAX_WEBHOOK_BYTES,
): Promise<{ ok: true; text: string } | { ok: false }> {
  if (!request.body) return { ok: true, text: "" };
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      return { ok: false };
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, text: new TextDecoder("utf-8").decode(bytes) };
}

// The event id header (x-razorpay-event-id): the key that makes a repeated delivery
// harmless. Anything that is not a plain token is refused.
export function parseEventId(header: string | null): string | null {
  if (header === null) return null;
  return /^[A-Za-z0-9_.-]{1,100}$/.test(header) ? header : null;
}

// What is kept in payment_events.payload. Razorpay's payload also carries the payer's
// email, phone number, UPI id and card details; none of that is needed to explain what
// happened to an order, so none of it is stored.
export type StoredEvent = {
  event: string;
  created_at: number | null;
  order_id: string;
  payment_id: string;
  amount: number;
  currency: string;
  status: string;
  method: string | null;
  error_code: string | null;
};

export type WebhookAction =
  | {
      kind: "activate";
      eventType: "payment.captured" | "order.paid";
      orderId: string;
      paymentId: string;
      amountPaise: number;
      currency: string;
      record: StoredEvent;
    }
  | {
      kind: "failed";
      orderId: string;
      paymentId: string;
      record: StoredEvent;
    }
  | { kind: "ignore" };

const paymentEntity = z.object({
  id: razorpayId,
  order_id: razorpayId,
  // Within the database's integer column: a larger value would make the SQL function
  // raise on every delivery, and Razorpay would retry it for ever.
  amount: z.number().int().positive().max(2_147_483_647),
  currency: z.string().min(1).max(10),
  status: z.string(),
  method: z.string().max(40).nullish(),
  error_code: z.string().max(100).nullish(),
});

const orderEntity = z.object({ id: razorpayId, status: z.string() });

const envelope = z.object({
  event: z.string(),
  created_at: z.number().optional(),
  payload: z
    .object({
      payment: z.object({ entity: z.unknown() }).optional(),
      order: z.object({ entity: z.unknown() }).optional(),
    })
    .optional(),
});

const IGNORE: WebhookAction = { kind: "ignore" };

// The events that change an order. When one of them is ignored the route says so in the
// log (its name only): that is the one place where a student who really paid could be
// dropped, for example if Razorpay changed a field this code reads.
const ACTED_ON = new Set(["payment.captured", "order.paid", "payment.failed"]);

export function actedOnEventName(body: unknown): string | null {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return null;
  }
  const { event } = body as { event?: unknown };
  return typeof event === "string" && ACTED_ON.has(event) ? event : null;
}

// Only a captured payment activates a plan: an authorised-but-not-captured payment, or a
// payload that does not say, is ignored (fail closed). A failed attempt is only noted.
export function routeWebhookEvent(body: unknown): WebhookAction {
  const outer = envelope.safeParse(body);
  if (!outer.success) return IGNORE;
  const { event, created_at: createdAt, payload } = outer.data;

  const payment = paymentEntity.safeParse(payload?.payment?.entity);
  if (!payment.success) return IGNORE;
  const p = payment.data;

  const record: StoredEvent = {
    event,
    created_at: createdAt ?? null,
    order_id: p.order_id,
    payment_id: p.id,
    amount: p.amount,
    currency: p.currency,
    status: p.status,
    method: p.method ?? null,
    error_code: p.error_code ?? null,
  };

  if (event === "payment.captured" && p.status === "captured") {
    return {
      kind: "activate",
      eventType: "payment.captured",
      orderId: p.order_id,
      paymentId: p.id,
      amountPaise: p.amount,
      currency: p.currency,
      record,
    };
  }

  if (event === "order.paid" && p.status === "captured") {
    const order = orderEntity.safeParse(payload?.order?.entity);
    // The order in the event must be the order the payment is for, and paid.
    if (!order.success || order.data.status !== "paid") return IGNORE;
    if (order.data.id !== p.order_id) return IGNORE;
    return {
      kind: "activate",
      eventType: "order.paid",
      orderId: p.order_id,
      paymentId: p.id,
      amountPaise: p.amount,
      currency: p.currency,
      record,
    };
  }

  if (event === "payment.failed" && p.status === "failed") {
    return { kind: "failed", orderId: p.order_id, paymentId: p.id, record };
  }

  return IGNORE;
}

const NORMAL_RESULTS = new Set([
  "activated",
  "already_active",
  "duplicate_event",
  "marked_failed",
  "ignored",
]);
// Cannot succeed on a retry, but a person should look at it.
const ATTENTION_RESULTS = new Set([
  "unknown_order",
  "amount_mismatch",
  "not_payable",
  // A second purchase of a plan that can be bought once: the money was taken and no plan
  // was made, so a person refunds it by hand (DEC-74). A retry cannot change it.
  "duplicate_plan",
]);

// What the route answers for what the SQL function returned. Razorpay retries any answer
// that is not 2xx, so every result that a retry cannot change is a 200; only a result that
// is not understood is a 5xx.
export function webhookOutcome(value: unknown): {
  status: 200 | 500;
  result: string;
  attention: boolean;
} {
  const result =
    typeof value === "object" && value !== null && !Array.isArray(value)
      ? (value as { result?: unknown }).result
      : undefined;
  if (typeof result === "string") {
    if (NORMAL_RESULTS.has(result)) {
      return { status: 200, result, attention: false };
    }
    if (ATTENTION_RESULTS.has(result)) {
      return { status: 200, result, attention: true };
    }
  }
  return { status: 500, result: "unknown", attention: true };
}
