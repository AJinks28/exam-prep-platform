import { runAll } from "./helpers/cleanup";
import { expect, test, type BrowserContext } from "@playwright/test";
import { adminClient, type Admin } from "./helpers/admin";
import { openSession } from "./helpers/app";
import {
  checkoutKeys,
  deleteEvents,
  eventsById,
  firstPlan,
  insertOrder,
  isAboutDaysFromNow,
  newEventId,
  newPaymentId,
  paymentByOrder,
  signedPayment,
  signWebhook,
  subscriptionsOf,
  webhookBody,
  webhookSecretFromEnv,
} from "./helpers/payments";
import {
  createUser,
  deleteUser,
  setPlan,
  type TestUser,
} from "./helpers/users";
import { checkoutSignature } from "../src/lib/payments/signature";

// The Razorpay webhook (W4-03): the safety net for a payment whose browser closed. The
// suite signs its own deliveries with the webhook secret (the app server has the same
// value in its environment), so no tunnel is needed; a real delivery from Razorpay is
// tested by hand once the webhook is set up in the dashboard. A made-up secret is enough.
const keys = checkoutKeys();
const secret = webhookSecretFromEnv();

test.describe("webhook", () => {
  test.skip(
    !keys || !secret,
    "RAZORPAY_WEBHOOK_SECRET (and the Razorpay key variables) are not set: the webhook tests need them (made-up values are enough)",
  );

  let admin: Admin;
  let plan: Awaited<ReturnType<typeof firstPlan>>;
  let student: TestUser;
  let studentContext: BrowserContext;
  const whSecret = secret ?? "";

  test.beforeAll(async ({ browser }) => {
    admin = adminClient();
    plan = await firstPlan(admin);
    student = await createUser(admin, { plan: "none" });
    ({ context: studentContext } = await openSession(browser, student));
  });

  test.afterAll(async () => {
    await runAll([
      async () => void (await studentContext?.close()),
      async () => student && (await deleteUser(admin, student.id)),
      async () => deleteEvents(admin),
    ]);
  });

  test.beforeEach(async () => {
    await setPlan(admin, student.id, "none");
  });

  const eventId = newEventId;

  // One delivery, signed like Razorpay does unless a test says otherwise.
  async function deliver(
    request: import("@playwright/test").APIRequestContext,
    raw: string,
    options: {
      id?: string | null;
      signature?: string | null;
      secret?: string;
    } = {},
  ) {
    const headers: Record<string, string> = {
      "content-type": "application/json",
    };
    const signature =
      options.signature === undefined
        ? signWebhook(raw, options.secret ?? whSecret)
        : options.signature;
    if (signature !== null) headers["x-razorpay-signature"] = signature;
    const id = options.id === undefined ? eventId() : options.id;
    if (id !== null) headers["x-razorpay-event-id"] = id;
    return request.post("/api/webhooks/razorpay", {
      headers,
      data: Buffer.from(raw),
    });
  }

  test.describe("what is refused (AC-PAY-04)", () => {
    test("a missing, forged or wrong-secret signature is refused and changes nothing", async ({
      request,
    }) => {
      const { orderId } = await insertOrder(admin, student.id, plan);
      const raw = webhookBody("payment.captured", {
        orderId,
        amount: plan.price_paise,
      });
      const id = eventId();
      const flipped = signWebhook(raw, whSecret);
      const bad = [
        null,
        "",
        "not-a-signature",
        (flipped[0] === "0" ? "1" : "0") + flipped.slice(1),
        signWebhook(raw, `${whSecret}x`),
        // The API key secret is not the webhook secret.
        signWebhook(raw, keys?.secret ?? "x"),
        // A good signature, but of another body.
        signWebhook(`${raw} `, whSecret),
      ];
      for (const signature of bad) {
        const response = await deliver(request, raw, { id, signature });
        expect(response.status(), String(signature)).toBe(400);
      }
      expect((await paymentByOrder(admin, orderId))?.status).toBe("created");
      expect(await subscriptionsOf(admin, student.id)).toHaveLength(0);
      expect(await eventsById(admin, [id])).toHaveLength(0);
    });

    test("the signature covers the raw bytes: the same JSON re-spaced does not verify", async ({
      request,
    }) => {
      const { orderId } = await insertOrder(admin, student.id, plan);
      const raw = webhookBody("payment.captured", {
        orderId,
        amount: plan.price_paise,
      });
      const respaced = JSON.stringify(JSON.parse(raw), null, 2);
      expect(respaced).not.toBe(raw);
      const response = await deliver(request, respaced, {
        signature: signWebhook(raw, whSecret),
      });
      expect(response.status()).toBe(400);
      expect(await subscriptionsOf(admin, student.id)).toHaveLength(0);
    });

    test("a missing or odd event id, JSON that does not parse and a huge body are refused", async ({
      request,
    }) => {
      const { orderId } = await insertOrder(admin, student.id, plan);
      const raw = webhookBody("payment.captured", {
        orderId,
        amount: plan.price_paise,
      });
      expect((await deliver(request, raw, { id: null })).status()).toBe(400);
      expect((await deliver(request, raw, { id: "bad id!" })).status()).toBe(
        400,
      );
      expect((await deliver(request, "{not json")).status()).toBe(400);
      const huge = "x".repeat(300 * 1024);
      expect((await deliver(request, huge)).status()).toBe(413);
      expect(await subscriptionsOf(admin, student.id)).toHaveLength(0);
    });

    test("only POST is answered", async ({ request }) => {
      expect((await request.get("/api/webhooks/razorpay")).status()).toBe(405);
    });
  });

  test.describe("activation (AC-PAY-02, 03, 07)", () => {
    test("payment.captured activates the plan with no browser involved", async ({
      request,
    }) => {
      const { orderId } = await insertOrder(admin, student.id, plan);
      const paymentId = newPaymentId();
      const id = eventId();
      const response = await deliver(
        request,
        webhookBody("payment.captured", {
          orderId,
          paymentId,
          amount: plan.price_paise,
        }),
        { id },
      );
      expect(response.status()).toBe(200);
      expect(await response.json()).toEqual({ status: "activated" });

      expect(await paymentByOrder(admin, orderId)).toMatchObject({
        status: "paid",
        razorpay_payment_id: paymentId,
      });
      const subs = await subscriptionsOf(admin, student.id);
      expect(subs).toHaveLength(1);
      expect(isAboutDaysFromNow(subs[0].ends_at, plan.duration_days)).toBe(
        true,
      );

      // The event is kept, without the payer's personal details.
      const [event] = await eventsById(admin, [id]);
      expect(event.event_type).toBe("payment.captured");
      expect(event.payload).toMatchObject({
        order_id: orderId,
        payment_id: paymentId,
        amount: plan.price_paise,
        status: "captured",
      });
      const kept = JSON.stringify(event.payload);
      for (const personal of [
        "payer@example.test",
        "+919999999999",
        "payer@upi",
      ]) {
        expect(kept).not.toContain(personal);
      }
    });

    test("order.paid on its own, with no payment.captured before it, activates the plan", async ({
      request,
    }) => {
      const { orderId } = await insertOrder(admin, student.id, plan);
      const paymentId = newPaymentId();
      const response = await deliver(
        request,
        webhookBody("order.paid", {
          orderId,
          paymentId,
          amount: plan.price_paise,
        }),
      );
      expect(response.status()).toBe(200);
      expect((await response.json()).status).toBe("activated");
      expect(await paymentByOrder(admin, orderId)).toMatchObject({
        status: "paid",
        razorpay_payment_id: paymentId,
      });
      expect(await subscriptionsOf(admin, student.id)).toHaveLength(1);
    });

    test("the same delivery twice extends nothing (AC-PAY-03)", async ({
      request,
    }) => {
      const { orderId } = await insertOrder(admin, student.id, plan);
      const raw = webhookBody("payment.captured", {
        orderId,
        amount: plan.price_paise,
      });
      const id = eventId();
      expect((await (await deliver(request, raw, { id })).json()).status).toBe(
        "activated",
      );
      const [first] = await subscriptionsOf(admin, student.id);
      const again = await deliver(request, raw, { id });
      expect(again.status()).toBe(200);
      expect((await again.json()).status).toBe("duplicate_event");
      const subs = await subscriptionsOf(admin, student.id);
      expect(subs).toHaveLength(1);
      expect(subs[0].ends_at).toBe(first.ends_at);
      expect(await eventsById(admin, [id])).toHaveLength(1);
    });

    test("order.paid after payment.captured, a different event for the same order, extends nothing", async ({
      request,
    }) => {
      const { orderId } = await insertOrder(admin, student.id, plan);
      const paymentId = newPaymentId();
      const a = eventId();
      const b = eventId();
      await deliver(
        request,
        webhookBody("payment.captured", {
          orderId,
          paymentId,
          amount: plan.price_paise,
        }),
        { id: a },
      );
      const response = await deliver(
        request,
        webhookBody("order.paid", {
          orderId,
          paymentId,
          amount: plan.price_paise,
        }),
        { id: b },
      );
      expect(response.status()).toBe(200);
      expect((await response.json()).status).toBe("already_active");
      expect(await subscriptionsOf(admin, student.id)).toHaveLength(1);
      expect(await eventsById(admin, [a, b])).toHaveLength(2);
    });

    test("a student with a plan who pays gets the length added to it (AC-PAY-07)", async ({
      request,
    }) => {
      await setPlan(admin, student.id, "active");
      const [current] = await subscriptionsOf(admin, student.id);
      const { orderId } = await insertOrder(admin, student.id, plan);
      await deliver(
        request,
        webhookBody("payment.captured", { orderId, amount: plan.price_paise }),
      );
      const subs = await subscriptionsOf(admin, student.id);
      expect(subs).toHaveLength(2);
      const expected =
        Date.parse(current.ends_at) + plan.duration_days * 86_400_000;
      expect(Math.abs(Date.parse(subs[1].ends_at) - expected)).toBeLessThan(
        60_000,
      );
    });

    test("the webhook first, then the browser: the verify route gives the same answer", async ({
      request,
    }) => {
      const { orderId } = await insertOrder(admin, student.id, plan);
      const paid = signedPayment(orderId, keys?.secret ?? "");
      await deliver(
        request,
        webhookBody("payment.captured", {
          orderId,
          paymentId: paid.razorpay_payment_id,
          amount: plan.price_paise,
        }),
      );
      const [subscription] = await subscriptionsOf(admin, student.id);
      const verified = await studentContext.request.post(
        "/api/payments/verify",
        {
          data: paid,
        },
      );
      expect(verified.status()).toBe(200);
      expect((await verified.json()).status).toBe("active");
      const subs = await subscriptionsOf(admin, student.id);
      expect(subs).toHaveLength(1);
      expect(subs[0].ends_at).toBe(subscription.ends_at);
    });

    test("the browser first, then the webhook: nothing is extended", async ({
      request,
    }) => {
      const { orderId } = await insertOrder(admin, student.id, plan);
      const paid = signedPayment(orderId, keys?.secret ?? "");
      expect(
        (
          await studentContext.request.post("/api/payments/verify", {
            data: paid,
          })
        ).status(),
      ).toBe(200);
      const response = await deliver(
        request,
        webhookBody("payment.captured", {
          orderId,
          paymentId: paid.razorpay_payment_id,
          amount: plan.price_paise,
        }),
      );
      expect((await response.json()).status).toBe("already_active");
      expect(await subscriptionsOf(admin, student.id)).toHaveLength(1);
    });

    // The two tests below check the outcome when deliveries overlap; they do not prove the
    // locks (the window is milliseconds: see DEC-59 and the QA checklist, where the locks
    // are proven by holding one transaction open and starting a second).
    test("five deliveries of one event at the same moment make one subscription", async ({
      request,
    }) => {
      const { orderId } = await insertOrder(admin, student.id, plan);
      const raw = webhookBody("payment.captured", {
        orderId,
        amount: plan.price_paise,
      });
      const id = eventId();
      const responses = await Promise.all(
        Array.from({ length: 5 }, () => deliver(request, raw, { id })),
      );
      expect(responses.map((r) => r.status())).toEqual([
        200, 200, 200, 200, 200,
      ]);
      const results = (await Promise.all(responses.map((r) => r.json()))).map(
        (b) => b.status,
      );
      expect(results.filter((r) => r === "activated")).toHaveLength(1);
      expect(await subscriptionsOf(admin, student.id)).toHaveLength(1);
      expect(await eventsById(admin, [id])).toHaveLength(1);
    });

    test("a webhook and a verify at the same moment make one subscription", async ({
      request,
    }) => {
      const { orderId } = await insertOrder(admin, student.id, plan);
      const paid = signedPayment(orderId, keys?.secret ?? "");
      const [hook, verify] = await Promise.all([
        deliver(
          request,
          webhookBody("payment.captured", {
            orderId,
            paymentId: paid.razorpay_payment_id,
            amount: plan.price_paise,
          }),
        ),
        studentContext.request.post("/api/payments/verify", { data: paid }),
      ]);
      expect([hook.status(), verify.status()]).toEqual([200, 200]);
      expect(await subscriptionsOf(admin, student.id)).toHaveLength(1);
    });
  });

  test.describe("what activates nothing", () => {
    test("a wrong amount or currency is answered 200 and activates nothing", async ({
      request,
    }) => {
      const { orderId } = await insertOrder(admin, student.id, plan);
      const ids: string[] = [];
      for (const [amount, currency] of [
        [plan.price_paise - 100, "INR"],
        [plan.price_paise + 100, "INR"],
        [plan.price_paise, "USD"],
      ] as const) {
        const id = eventId();
        ids.push(id);
        const response = await deliver(
          request,
          webhookBody("payment.captured", { orderId, amount, currency }),
          { id },
        );
        expect(response.status()).toBe(200);
        expect((await response.json()).status).toBe("amount_mismatch");
      }
      expect((await paymentByOrder(admin, orderId))?.status).toBe("created");
      expect(await subscriptionsOf(admin, student.id)).toHaveLength(0);
      expect(await eventsById(admin, ids)).toHaveLength(3);
    });

    test("an order we never made is answered 200, recorded, and changes nothing", async ({
      request,
    }) => {
      const id = eventId();
      const response = await deliver(
        request,
        webhookBody("payment.captured", {
          orderId: "order_e2e_nobody",
          amount: plan.price_paise,
        }),
        { id },
      );
      expect(response.status()).toBe(200);
      expect((await response.json()).status).toBe("unknown_order");
      expect(await eventsById(admin, [id])).toHaveLength(1);
      expect(await subscriptionsOf(admin, student.id)).toHaveLength(0);
    });

    test("a refunded order is not activated by a late capture", async ({
      request,
    }) => {
      const { orderId } = await insertOrder(
        admin,
        student.id,
        plan,
        "refunded",
      );
      const response = await deliver(
        request,
        webhookBody("payment.captured", { orderId, amount: plan.price_paise }),
      );
      expect((await response.json()).status).toBe("not_payable");
      expect(await subscriptionsOf(admin, student.id)).toHaveLength(0);
    });

    test("a payment that is not captured, and events we do not act on, are ignored and not recorded", async ({
      request,
    }) => {
      const { orderId } = await insertOrder(admin, student.id, plan);
      const ids: string[] = [];
      for (const raw of [
        webhookBody("payment.captured", {
          orderId,
          amount: plan.price_paise,
          status: "authorized",
        }),
        webhookBody("payment.authorized", {
          orderId,
          amount: plan.price_paise,
        }),
        webhookBody("refund.created", { orderId, amount: plan.price_paise }),
        JSON.stringify({ event: "order.created", payload: {} }),
      ]) {
        const id = eventId();
        ids.push(id);
        const response = await deliver(request, raw, { id });
        expect(response.status()).toBe(200);
        expect((await response.json()).status).toBe("not_handled");
      }
      expect((await paymentByOrder(admin, orderId))?.status).toBe("created");
      expect(await subscriptionsOf(admin, student.id)).toHaveLength(0);
      expect(await eventsById(admin, ids)).toHaveLength(0);
    });
  });

  test.describe("a failed attempt", () => {
    test("payment.failed marks a created order failed; a retry on it still activates", async ({
      request,
    }) => {
      const { orderId } = await insertOrder(admin, student.id, plan);
      const failed = await deliver(
        request,
        webhookBody("payment.failed", { orderId, amount: plan.price_paise }),
      );
      expect((await failed.json()).status).toBe("marked_failed");
      expect(await paymentByOrder(admin, orderId)).toMatchObject({
        status: "failed",
        razorpay_payment_id: null,
      });
      expect(await subscriptionsOf(admin, student.id)).toHaveLength(0);

      const paymentId = newPaymentId();
      const paid = await deliver(
        request,
        webhookBody("payment.captured", {
          orderId,
          paymentId,
          amount: plan.price_paise,
        }),
      );
      expect((await paid.json()).status).toBe("activated");
      expect(await paymentByOrder(admin, orderId)).toMatchObject({
        status: "paid",
        razorpay_payment_id: paymentId,
      });
      expect(await subscriptionsOf(admin, student.id)).toHaveLength(1);
    });

    test("the same failure delivered twice, and a failure for an order we never made, are answered 200 and recorded once", async ({
      request,
    }) => {
      const { orderId } = await insertOrder(admin, student.id, plan);
      const raw = webhookBody("payment.failed", {
        orderId,
        amount: plan.price_paise,
      });
      const id = eventId();
      expect((await (await deliver(request, raw, { id })).json()).status).toBe(
        "marked_failed",
      );
      const again = await deliver(request, raw, { id });
      expect(again.status()).toBe(200);
      expect((await again.json()).status).toBe("duplicate_event");
      expect(await eventsById(admin, [id])).toHaveLength(1);

      const unknownId = eventId();
      const unknown = await deliver(
        request,
        webhookBody("payment.failed", {
          orderId: "order_e2e_nobody",
          amount: plan.price_paise,
        }),
        { id: unknownId },
      );
      expect(unknown.status()).toBe(200);
      expect((await unknown.json()).status).toBe("unknown_order");
      expect(await eventsById(admin, [unknownId])).toHaveLength(1);
    });

    test("a failure that arrives after the capture does not undo it", async ({
      request,
    }) => {
      const { orderId } = await insertOrder(admin, student.id, plan);
      await deliver(
        request,
        webhookBody("payment.captured", { orderId, amount: plan.price_paise }),
      );
      const late = await deliver(
        request,
        webhookBody("payment.failed", { orderId, amount: plan.price_paise }),
      );
      expect(late.status()).toBe(200);
      expect((await late.json()).status).toBe("ignored");
      expect((await paymentByOrder(admin, orderId))?.status).toBe("paid");
      expect(await subscriptionsOf(admin, student.id)).toHaveLength(1);
    });
  });

  // A checkout signature (order id and payment id, the same HMAC construction) is not a
  // webhook signature: the signed bytes are different.
  test("a checkout signature is not accepted as a webhook signature", async ({
    request,
  }) => {
    const { orderId } = await insertOrder(admin, student.id, plan);
    const raw = webhookBody("payment.captured", {
      orderId,
      amount: plan.price_paise,
    });
    const response = await deliver(request, raw, {
      signature: checkoutSignature(orderId, "pay_x", whSecret),
    });
    expect(response.status()).toBe(400);
  });
});
