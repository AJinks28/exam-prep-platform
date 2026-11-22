import { describe, expect, it } from "vitest";
import {
  actedOnEventName,
  declaredTooLarge,
  MAX_WEBHOOK_BYTES,
  parseEventId,
  readTextCapped,
  routeWebhookEvent,
  webhookOutcome,
} from "@/lib/payments/webhook";

// Shaped like Razorpay's deliveries, with the personal fields a real one carries.
const payment = (overrides: Record<string, unknown> = {}) => ({
  id: "pay_Abc123",
  entity: "payment",
  amount: 29900,
  currency: "INR",
  status: "captured",
  order_id: "order_Xyz789",
  method: "upi",
  captured: true,
  email: "student@example.test",
  contact: "+919999999999",
  vpa: "student@upi",
  card: { last4: "1111", network: "Visa" },
  error_code: null,
  created_at: 1700000000,
  ...overrides,
});

const captured = (paymentOverrides: Record<string, unknown> = {}) => ({
  entity: "event",
  account_id: "acc_1",
  event: "payment.captured",
  created_at: 1700000005,
  payload: { payment: { entity: payment(paymentOverrides) } },
});

const orderPaid = (
  orderOverrides: Record<string, unknown> = {},
  paymentOverrides: Record<string, unknown> = {},
) => ({
  entity: "event",
  event: "order.paid",
  created_at: 1700000006,
  payload: {
    payment: { entity: payment(paymentOverrides) },
    order: {
      entity: {
        id: "order_Xyz789",
        amount: 29900,
        amount_paid: 29900,
        status: "paid",
        ...orderOverrides,
      },
    },
  },
});

const failed = (paymentOverrides: Record<string, unknown> = {}) => ({
  entity: "event",
  event: "payment.failed",
  created_at: 1700000007,
  payload: {
    payment: {
      entity: payment({
        status: "failed",
        captured: false,
        error_code: "BAD_REQUEST_ERROR",
        ...paymentOverrides,
      }),
    },
  },
});

describe("routeWebhookEvent: activation events", () => {
  it("payment.captured activates the order, with the amount and currency from the payload", () => {
    expect(routeWebhookEvent(captured())).toMatchObject({
      kind: "activate",
      orderId: "order_Xyz789",
      paymentId: "pay_Abc123",
      amountPaise: 29900,
      currency: "INR",
      eventType: "payment.captured",
    });
  });

  it("order.paid activates the same way", () => {
    expect(routeWebhookEvent(orderPaid())).toMatchObject({
      kind: "activate",
      orderId: "order_Xyz789",
      paymentId: "pay_Abc123",
      amountPaise: 29900,
      eventType: "order.paid",
    });
  });

  it("does not activate a payment whose status is not captured", () => {
    for (const status of ["authorized", "failed", "created", "refunded", ""]) {
      expect(routeWebhookEvent(captured({ status }))).toEqual({
        kind: "ignore",
      });
      expect(routeWebhookEvent(orderPaid({}, { status }))).toEqual({
        kind: "ignore",
      });
    }
  });

  it("does not activate order.paid when the order is not paid or is another order", () => {
    expect(routeWebhookEvent(orderPaid({ status: "attempted" }))).toEqual({
      kind: "ignore",
    });
    expect(routeWebhookEvent(orderPaid({ id: "order_Other" }))).toEqual({
      kind: "ignore",
    });
  });

  it("ignores a payment without an order (a payment link, a direct payment)", () => {
    expect(routeWebhookEvent(captured({ order_id: null }))).toEqual({
      kind: "ignore",
    });
    expect(routeWebhookEvent(captured({ order_id: undefined }))).toEqual({
      kind: "ignore",
    });
  });

  it("ignores ids that are not Razorpay-shaped (a pipe, spaces)", () => {
    expect(routeWebhookEvent(captured({ id: "pay_a|b" }))).toEqual({
      kind: "ignore",
    });
    expect(routeWebhookEvent(captured({ order_id: "order a" }))).toEqual({
      kind: "ignore",
    });
  });

  it("ignores an amount that is not a positive whole number of paise", () => {
    // 2147483648 does not fit the database's integer column: it would make the SQL
    // function raise on every delivery and Razorpay retry forever.
    for (const amount of [0, -5, 299.5, "29900", null, 2_147_483_648]) {
      expect(routeWebhookEvent(captured({ amount }))).toEqual({
        kind: "ignore",
      });
    }
  });
});

describe("routeWebhookEvent: failure and other events", () => {
  it("payment.failed marks the order failed", () => {
    expect(routeWebhookEvent(failed())).toMatchObject({
      kind: "failed",
      orderId: "order_Xyz789",
      paymentId: "pay_Abc123",
    });
  });

  it("does not treat a payment.failed whose payment is captured as a failure", () => {
    expect(routeWebhookEvent(failed({ status: "captured" }))).toEqual({
      kind: "ignore",
    });
  });

  it("ignores events it does not act on", () => {
    for (const event of [
      "payment.authorized",
      "refund.created",
      "order.created",
      "payment.dispute.created",
      "",
    ]) {
      expect(routeWebhookEvent({ ...captured(), event })).toEqual({
        kind: "ignore",
      });
    }
  });

  it("ignores anything that is not an event", () => {
    for (const body of [
      null,
      undefined,
      "payment.captured",
      42,
      [],
      {},
      { event: "payment.captured" },
      { event: "payment.captured", payload: {} },
      { event: "payment.captured", payload: { payment: {} } },
      { event: "payment.captured", payload: { payment: { entity: "x" } } },
      { event: 5, payload: {} },
    ]) {
      expect(routeWebhookEvent(body)).toEqual({ kind: "ignore" });
    }
  });
});

describe("the record kept for each event (payment_events.payload)", () => {
  it("keeps ids, amount, status and method, and nothing personal", () => {
    const action = routeWebhookEvent(captured());
    if (action.kind !== "activate") throw new Error("expected activate");
    expect(action.record).toEqual({
      event: "payment.captured",
      created_at: 1700000005,
      order_id: "order_Xyz789",
      payment_id: "pay_Abc123",
      amount: 29900,
      currency: "INR",
      status: "captured",
      method: "upi",
      error_code: null,
    });
    const text = JSON.stringify(action.record);
    for (const personal of [
      "student@example.test",
      "+919999999999",
      "student@upi",
      "1111",
      "Visa",
    ]) {
      expect(text).not.toContain(personal);
    }
  });

  it("keeps the error code of a failed payment, and a missing method as null", () => {
    const action = routeWebhookEvent(failed({ method: undefined }));
    if (action.kind !== "failed") throw new Error("expected failed");
    expect(action.record).toMatchObject({
      event: "payment.failed",
      status: "failed",
      method: null,
      error_code: "BAD_REQUEST_ERROR",
    });
  });
});

describe("parseEventId", () => {
  it("accepts the header Razorpay sends", () => {
    expect(parseEventId("Gk3jsLbGq4Fq8E")).toBe("Gk3jsLbGq4Fq8E");
    expect(parseEventId("evt_1-2.3_x")).toBe("evt_1-2.3_x");
  });

  it("refuses a missing, empty, over-long or odd one", () => {
    for (const value of [
      null,
      "",
      " ",
      "a b",
      "a\nb",
      "a".repeat(101),
      "é",
      "a;b",
    ]) {
      expect(parseEventId(value)).toBeNull();
    }
  });
});

// The webhook is public and its body is read before the signature can be checked, so the
// size is capped first (a real delivery is a few kilobytes).
describe("size limit", () => {
  it("lets a declared length up to the limit through and refuses more", () => {
    expect(declaredTooLarge(null)).toBe(false);
    expect(declaredTooLarge("0")).toBe(false);
    expect(declaredTooLarge("4096")).toBe(false);
    expect(declaredTooLarge(String(MAX_WEBHOOK_BYTES))).toBe(false);
    expect(declaredTooLarge(String(MAX_WEBHOOK_BYTES + 1))).toBe(true);
    expect(declaredTooLarge("99999999999")).toBe(true);
  });

  it("does not trust a header that is not a number (the read body is checked too)", () => {
    for (const value of ["", "abc", "-1", "1e9", "12 34"]) {
      expect(declaredTooLarge(value)).toBe(false);
    }
  });
});

describe("webhookOutcome", () => {
  it("answers 200 for every normal result, so Razorpay stops retrying", () => {
    for (const result of [
      "activated",
      "already_active",
      "duplicate_event",
      "marked_failed",
      "ignored",
    ]) {
      expect(webhookOutcome({ result })).toEqual({
        status: 200,
        result,
        attention: false,
      });
    }
  });

  // These cannot succeed on a retry, so they are answered 200 too, but each is something
  // a person should look at: an order we never made, an amount that is not the order's, a
  // refunded payment that was captured again.
  it("answers 200 but flags what needs attention", () => {
    for (const result of [
      "unknown_order",
      "amount_mismatch",
      "not_payable",
      "duplicate_plan",
    ]) {
      expect(webhookOutcome({ result })).toEqual({
        status: 200,
        result,
        attention: true,
      });
    }
  });

  it("answers 5xx for anything it does not recognise, so Razorpay retries", () => {
    for (const value of [
      null,
      undefined,
      "activated",
      5,
      [],
      {},
      { result: 1 },
      { result: "something_new" },
    ]) {
      expect(webhookOutcome(value).status).toBe(500);
    }
  });
});

describe("readTextCapped", () => {
  const post = (body: BodyInit) =>
    new Request("http://localhost/api/webhooks/razorpay", {
      method: "POST",
      body,
      // @ts-expect-error: Node requires duplex for a streamed body; the DOM types omit it.
      duplex: "half",
    });

  it("returns the text of a body within the limit", async () => {
    expect(await readTextCapped(post('{"a":"b"}'), 1024)).toEqual({
      ok: true,
      text: '{"a":"b"}',
    });
  });

  it("decodes UTF-8 and returns an empty body as an empty string", async () => {
    expect(await readTextCapped(post("caf\u00e9"), 1024)).toEqual({
      ok: true,
      text: "caf\u00e9",
    });
    expect(
      await readTextCapped(new Request("http://x/", { method: "POST" }), 8),
    ).toEqual({
      ok: true,
      text: "",
    });
  });

  it("accepts a body of exactly the limit and refuses one byte more", async () => {
    expect((await readTextCapped(post("a".repeat(100)), 100)).ok).toBe(true);
    expect((await readTextCapped(post("a".repeat(101)), 100)).ok).toBe(false);
  });

  it("counts bytes, not characters", async () => {
    // 51 two-byte characters: 51 characters, 102 bytes.
    expect((await readTextCapped(post("\u00e9".repeat(51)), 100)).ok).toBe(
      false,
    );
  });

  // The point of reading as a stream: a body with no Content-Length (chunked) is cut off
  // at the limit instead of being buffered whole, however long it goes on.
  it("stops reading an endless chunked body soon after the limit", async () => {
    let pulled = 0;
    const endless = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled += 1;
        controller.enqueue(new Uint8Array(1024).fill(97));
        if (pulled > 100_000) controller.close();
      },
    });
    const read = await readTextCapped(post(endless), 10 * 1024);
    expect(read.ok).toBe(false);
    // The limit is 10 chunks; a few more may already be queued, but nowhere near all.
    expect(pulled).toBeLessThan(40);
  });
});

describe("actedOnEventName", () => {
  it("names the events that would have changed an order", () => {
    for (const event of ["payment.captured", "order.paid", "payment.failed"]) {
      expect(actedOnEventName({ event, payload: {} })).toBe(event);
    }
  });

  it("is null for every other event and for anything that is not an event", () => {
    for (const body of [
      { event: "refund.created" },
      { event: "payment.authorized" },
      { event: 5 },
      {},
      null,
      "payment.captured",
      [],
    ]) {
      expect(actedOnEventName(body)).toBeNull();
    }
  });
});
