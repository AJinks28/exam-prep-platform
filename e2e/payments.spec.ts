import { runAll } from "./helpers/cleanup";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { adminClient, type Admin } from "./helpers/admin";
import { openSession } from "./helpers/app";
import {
  checkoutKeys,
  firstPlan,
  insertOrder,
  isAboutDaysFromNow,
  isRazorpayTestKey,
  paymentByOrder,
  paymentsOf,
  signedPayment,
  subscriptionsOf,
} from "./helpers/payments";
import {
  createUser,
  deleteUser,
  setPlan,
  type TestUser,
} from "./helpers/users";
import { checkoutSignature } from "../src/lib/payments/signature";

// Payments (W4-02): the verify route, the create-order route and the Buy button. Razorpay
// itself is never driven: Checkout is a cross-origin frame, so the tests replace
// window.Razorpay with a stand-in that "pays" by calling the page's handler with a
// signature the test computes from the key secret (the app server has the same secret),
// and the verify route and the database behind it are the real ones. Orders are made
// directly in the database (made-up ids), except for the one test that asks the app to
// create a real test-mode order, which needs real Razorpay test keys.
//
// The Razorpay values come from the environment (.env.local). A made-up key id and secret
// are enough for everything except that one test.
const keys = checkoutKeys();

type Rzp = { mode: string; opened: { order_id: string; amount: number }[] };

// A plan that can be bought once per person (DEC-74), made for one test. display_order 99
// keeps it behind the seeded plans, which other helpers pick "the first" from, and a run that
// is killed leaves a plan named "E2E ..." that the next run's start-up sweep removes.
async function insertOncePlan(admin: Admin) {
  const { data, error } = await admin
    .from("plans")
    .insert({
      name: `E2E once ${Math.random().toString(16).slice(2, 8)}`,
      price_paise: 100,
      duration_days: 7,
      one_per_student: true,
      display_order: 99,
    })
    .select("id, price_paise, duration_days")
    .single();
  if (error) throw new Error(`creating a plan: ${error.code}`);
  return data;
}

// The student's earlier purchase of that plan: a paid payment and its subscription.
async function insertPaidSubscription(
  admin: Admin,
  userId: string,
  plan: { id: string; price_paise: number },
) {
  const { data: paid, error } = await admin
    .from("payments")
    .insert({
      user_id: userId,
      plan_id: plan.id,
      razorpay_order_id: `e2e_once_${Math.random().toString(16).slice(2, 12)}`,
      amount_paise: plan.price_paise,
      status: "paid",
      paid_at: new Date().toISOString(),
    })
    .select("id")
    .single();
  if (error) throw new Error(`creating a payment: ${error.code}`);
  const { error: subError } = await admin.from("subscriptions").insert({
    user_id: userId,
    plan_id: plan.id,
    payment_id: paid.id,
    status: "active",
    starts_at: new Date(Date.now() - 86_400_000).toISOString(),
    ends_at: new Date(Date.now() + 6 * 86_400_000).toISOString(),
  });
  if (subError) throw new Error(`creating a subscription: ${subError.code}`);
}

// Neither the payments nor the subscriptions cascade from the plan.
async function removeOncePlan(admin: Admin, planId: string) {
  for (const table of ["subscriptions", "payments"] as const) {
    const { error } = await admin.from(table).delete().eq("plan_id", planId);
    if (error) throw new Error(`removing ${table}: ${error.code}`);
  }
  const { error } = await admin.from("plans").delete().eq("id", planId);
  if (error) throw new Error(`removing the plan: ${error.code}`);
}

test.describe("payments", () => {
  test.skip(
    !keys,
    "NEXT_PUBLIC_RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET are not set: the payment tests need them (made-up values are enough, except for the real create-order test)",
  );

  let admin: Admin;
  let plan: Awaited<ReturnType<typeof firstPlan>>;
  let student: TestUser;
  let other: TestUser;
  let adminUser: TestUser;
  let studentContext: BrowserContext;
  let adminContext: BrowserContext;
  let page: Page;
  const secret = keys?.secret ?? "";

  test.beforeAll(async ({ browser }) => {
    admin = adminClient();
    plan = await firstPlan(admin);
    student = await createUser(admin, { plan: "none" });
    other = await createUser(admin, { plan: "none", label: "other" });
    adminUser = await createUser(admin, { role: "admin" });
    ({ context: studentContext, page } = await openSession(browser, student));
    ({ context: adminContext } = await openSession(browser, adminUser));

    // Stand-in for Razorpay Checkout. open() acts according to window.__rzp.mode.
    await studentContext.exposeFunction(
      "signPayment",
      (orderId: string, paymentId: string) =>
        checkoutSignature(orderId, paymentId, secret),
    );
    await studentContext.addInitScript(() => {
      const state = { mode: "pay", opened: [] as unknown[] };
      (window as unknown as { __rzp: unknown }).__rzp = state;
      class FakeCheckout {
        handlers: Record<string, () => void> = {};
        constructor(
          private options: {
            order_id: string;
            amount: number;
            handler: (r: Record<string, string>) => void;
            modal: { ondismiss: () => void };
          },
        ) {}
        on(event: string, callback: () => void) {
          this.handlers[event] = callback;
        }
        open() {
          state.opened.push({
            order_id: this.options.order_id,
            amount: this.options.amount,
          });
          setTimeout(async () => {
            if (state.mode === "dismiss") return this.options.modal.ondismiss();
            if (state.mode === "fail")
              return this.handlers["payment.failed"]?.();
            const paymentId = `pay_e2e_${Math.random().toString(16).slice(2, 14)}`;
            const sign = (
              window as unknown as {
                signPayment: (o: string, p: string) => Promise<string>;
              }
            ).signPayment;
            this.options.handler({
              razorpay_order_id: this.options.order_id,
              razorpay_payment_id: paymentId,
              razorpay_signature: await sign(this.options.order_id, paymentId),
            });
            // A widget that also reports its closing after a payment.
            if (state.mode === "pay-dismiss") this.options.modal.ondismiss();
          }, 0);
        }
      }
      (window as unknown as { Razorpay: unknown }).Razorpay = FakeCheckout;
    });
  });

  test.afterAll(async () => {
    await runAll([
      async () => void (await studentContext?.close()),
      async () => void (await adminContext?.close()),
      async () => student && (await deleteUser(admin, student.id)),
      async () => other && (await deleteUser(admin, other.id)),
      async () => adminUser && (await deleteUser(admin, adminUser.id)),
    ]);
  });

  test.beforeEach(async () => {
    await setPlan(admin, student.id, "none");
    await setPlan(admin, other.id, "none");
  });

  const verify = (ctx: BrowserContext, data: unknown) =>
    ctx.request.post("/api/payments/verify", { data });

  test.describe("verify route", () => {
    test("a visitor who is not logged in gets 401, an admin 403", async ({
      request,
    }) => {
      const body = signedPayment("order_e2e_none", secret);
      expect(
        (await request.post("/api/payments/verify", { data: body })).status(),
      ).toBe(401);
      expect((await verify(adminContext, body)).status()).toBe(403);
    });

    test("only a JSON body is read, and only a valid one", async () => {
      const { orderId } = await insertOrder(admin, student.id, plan);
      const body = signedPayment(orderId, secret);
      const asText = await studentContext.request.post("/api/payments/verify", {
        headers: { "content-type": "text/plain" },
        data: JSON.stringify(body),
      });
      expect(asText.status()).toBe(415);
      for (const bad of [
        {},
        { ...body, razorpay_signature: "x" },
        { ...body, razorpay_order_id: "a|b" },
      ]) {
        expect((await verify(studentContext, bad)).status()).toBe(400);
      }
      expect((await paymentByOrder(admin, orderId))?.status).toBe("created");
      expect(await subscriptionsOf(admin, student.id)).toHaveLength(0);
    });

    test("a good signature activates the plan, and a repeat changes nothing", async () => {
      const { orderId } = await insertOrder(admin, student.id, plan);
      const body = signedPayment(orderId, secret);

      const first = await verify(studentContext, body);
      expect(first.status()).toBe(200);
      const answer = await first.json();
      expect(answer.status).toBe("active");
      expect(isAboutDaysFromNow(answer.endsAt, plan.duration_days)).toBe(true);

      const payment = await paymentByOrder(admin, orderId);
      expect(payment).toMatchObject({
        status: "paid",
        razorpay_payment_id: body.razorpay_payment_id,
      });
      expect(payment?.paid_at).not.toBeNull();
      const subs = await subscriptionsOf(admin, student.id);
      expect(subs).toHaveLength(1);
      expect(subs[0]).toMatchObject({
        status: "active",
        payment_id: payment?.id,
      });

      const again = await verify(studentContext, body);
      expect(again.status()).toBe(200);
      expect((await again.json()).endsAt).toBe(answer.endsAt);
      expect(await subscriptionsOf(admin, student.id)).toHaveLength(1);
    });

    // DEC-74: the last check is in the database. A second payment for a plan that can be
    // bought once (an order made before the first was paid, or two accounts of one person)
    // is recorded as paid, starts no plan, and the student is told it will be refunded.
    test("a second payment for a plan that can be bought once is recorded, starts no plan and is answered 409", async () => {
      const once = await insertOncePlan(admin);
      try {
        const first = await insertOrder(admin, student.id, once);
        expect(
          (
            await verify(studentContext, signedPayment(first.orderId, secret))
          ).status(),
        ).toBe(200);

        const second = await insertOrder(admin, student.id, once);
        const secondBody = signedPayment(second.orderId, secret);
        const answer = await verify(studentContext, secondBody);
        expect(answer.status()).toBe(409);
        const { error } = (await answer.json()) as { error: string };
        expect(error).toMatch(/already bought this plan/);
        expect(error).toMatch(/payment was received/);

        // The money is on record, with its payment id; no second plan was made.
        expect(await paymentByOrder(admin, second.orderId)).toMatchObject({
          status: "paid",
          razorpay_payment_id: secondBody.razorpay_payment_id,
        });
        const ofThatPlan = async () =>
          (await subscriptionsOf(admin, student.id)).filter(
            (sub) => sub.plan_id === once.id,
          );
        expect(await ofThatPlan()).toHaveLength(1);

        // The same confirmation again gives the same answer and still no plan.
        expect((await verify(studentContext, secondBody)).status()).toBe(409);
        expect(await ofThatPlan()).toHaveLength(1);
      } finally {
        await removeOncePlan(admin, once.id);
      }
    });

    test("a changed signature, a wrong secret or another order's signature activates nothing (AC-PAY-04)", async () => {
      const { orderId } = await insertOrder(admin, student.id, plan);
      const good = signedPayment(orderId, secret);
      const flipped = {
        ...good,
        razorpay_signature:
          (good.razorpay_signature[0] === "0" ? "1" : "0") +
          good.razorpay_signature.slice(1),
      };
      const wrongSecret = signedPayment(orderId, `${secret}x`);
      const otherOrder = {
        ...good,
        razorpay_signature: signedPayment(
          "order_e2e_other",
          secret,
          good.razorpay_payment_id,
        ).razorpay_signature,
      };
      for (const body of [flipped, wrongSecret, otherOrder]) {
        expect((await verify(studentContext, body)).status()).toBe(400);
      }
      expect(await paymentByOrder(admin, orderId)).toMatchObject({
        status: "created",
        razorpay_payment_id: null,
      });
      expect(await subscriptionsOf(admin, student.id)).toHaveLength(0);
    });

    test("another student's order, and an order nobody made, are not found", async () => {
      const theirs = await insertOrder(admin, other.id, plan);
      const answer = await verify(
        studentContext,
        signedPayment(theirs.orderId, secret),
      );
      expect(answer.status()).toBe(404);
      expect(
        (
          await verify(
            studentContext,
            signedPayment("order_e2e_unknown", secret),
          )
        ).status(),
      ).toBe(404);
      expect((await paymentByOrder(admin, theirs.orderId))?.status).toBe(
        "created",
      );
      expect(await subscriptionsOf(admin, other.id)).toHaveLength(0);
      expect(await subscriptionsOf(admin, student.id)).toHaveLength(0);
    });

    test("a refunded payment is not activated", async () => {
      const { orderId } = await insertOrder(
        admin,
        student.id,
        plan,
        "refunded",
      );
      expect(
        (await verify(studentContext, signedPayment(orderId, secret))).status(),
      ).toBe(409);
      expect(await subscriptionsOf(admin, student.id)).toHaveLength(0);
    });

    test("buying while subscribed adds the length to the end date (AC-PAY-07)", async () => {
      await setPlan(admin, student.id, "active");
      const [current] = await subscriptionsOf(admin, student.id);
      const { orderId } = await insertOrder(admin, student.id, plan);

      const answer = await (
        await verify(studentContext, signedPayment(orderId, secret))
      ).json();
      const expected =
        Date.parse(current.ends_at) + plan.duration_days * 86_400_000;
      expect(Math.abs(Date.parse(answer.endsAt) - expected)).toBeLessThan(
        60_000,
      );
      expect(await subscriptionsOf(admin, student.id)).toHaveLength(2);
    });

    // These check the outcome under load; they are not a reliable detector of a missing
    // lock (the window is milliseconds: with either lock removed they still passed). The
    // locks are proven by holding one transaction open and starting a second (QA checklist).
    test("five requests at the same moment for one order make one subscription", async () => {
      const { orderId } = await insertOrder(admin, student.id, plan);
      const body = signedPayment(orderId, secret);
      const answers = await Promise.all(
        Array.from({ length: 5 }, () => verify(studentContext, body)),
      );
      expect(answers.map((a) => a.status())).toEqual([200, 200, 200, 200, 200]);
      const ends = await Promise.all(
        answers.map(async (a) => (await a.json()).endsAt),
      );
      expect(new Set(ends).size).toBe(1);
      expect(await subscriptionsOf(admin, student.id)).toHaveLength(1);
    });

    test("six orders paid at the same moment all count, each after the one before", async () => {
      const orders = await Promise.all(
        Array.from({ length: 6 }, () => insertOrder(admin, student.id, plan)),
      );
      const answers = await Promise.all(
        orders.map((o) =>
          verify(studentContext, signedPayment(o.orderId, secret)),
        ),
      );
      expect(answers.map((a) => a.status())).toEqual([
        200, 200, 200, 200, 200, 200,
      ]);
      const subs = await subscriptionsOf(admin, student.id);
      expect(subs).toHaveLength(6);
      // Each is counted from the end of the one before, not from now: the ends are one
      // plan length apart.
      for (let i = 1; i < subs.length; i += 1) {
        const gap =
          Date.parse(subs[i].ends_at) - Date.parse(subs[i - 1].ends_at);
        expect(Math.abs(gap - plan.duration_days * 86_400_000)).toBeLessThan(
          60_000,
        );
      }
    });
  });

  test.describe("create-order route", () => {
    const create = (ctx: BrowserContext, data: unknown) =>
      ctx.request.post("/api/payments/create-order", { data });

    test("a visitor gets 401, an admin 403, and a body that is not JSON 415", async ({
      request,
    }) => {
      expect(
        (
          await request.post("/api/payments/create-order", {
            data: { planId: plan.id },
          })
        ).status(),
      ).toBe(401);
      expect((await create(adminContext, { planId: plan.id })).status()).toBe(
        403,
      );
      const asText = await studentContext.request.post(
        "/api/payments/create-order",
        {
          headers: { "content-type": "text/plain" },
          data: JSON.stringify({ planId: plan.id }),
        },
      );
      expect(asText.status()).toBe(415);
    });

    // DEC-74: refused before any order is made at Razorpay, so made-up keys are enough.
    test("a plan that can be bought once, which the student already has, is refused with 409 and no order is made", async () => {
      const once = await insertOncePlan(admin);
      try {
        await insertPaidSubscription(admin, student.id, once);
        const before = await paymentsOf(admin, student.id);
        const answer = await create(studentContext, { planId: once.id });
        expect(answer.status()).toBe(409);
        expect(await answer.json()).toEqual({
          error:
            "You have already bought this plan. It can be bought once per student.",
        });
        // No order, so no new payment row.
        expect(await paymentsOf(admin, student.id)).toHaveLength(before.length);
      } finally {
        await removeOncePlan(admin, once.id);
      }
    });

    test("a missing, malformed, unknown or retired plan is refused and nothing is made", async () => {
      expect((await create(studentContext, {})).status()).toBe(400);
      expect((await create(studentContext, { planId: "nope" })).status()).toBe(
        400,
      );
      expect(
        (
          await create(studentContext, {
            planId: "00000000-0000-4000-8000-000000000000",
          })
        ).status(),
      ).toBe(404);

      const { data: retired, error } = await admin
        .from("plans")
        .insert({
          name: "E2E retired plan",
          price_paise: 100,
          duration_days: 1,
          is_active: false,
        })
        .select("id")
        .single();
      if (error) throw new Error(`creating a retired plan: ${error.code}`);
      try {
        expect(
          (await create(studentContext, { planId: retired.id })).status(),
        ).toBe(404);
      } finally {
        await admin.from("plans").delete().eq("id", retired.id);
      }
      expect(await paymentsOf(admin, student.id)).toHaveLength(0);
    });

    test.describe("with real Razorpay test keys", () => {
      test.skip(
        !keys || !isRazorpayTestKey(keys.keyId),
        "NEXT_PUBLIC_RAZORPAY_KEY_ID is not a Razorpay test-mode key (rzp_test_...): the app cannot create a real order",
      );

      test("the order is for the plan's price whatever the browser says (AC-PAY-05)", async () => {
        const body = {
          planId: plan.id,
          amount: 1,
          amount_paise: 1,
          currency: "USD",
          duration_days: 9999,
        };
        let response = await create(studentContext, body);
        // This test calls Razorpay's own API, which is not what it is about (the amounts
        // are): one answer of 502 (the app's "could not reach the payment service") is
        // tried once more. The orphan order of the first try is harmless.
        if (response.status() === 502)
          response = await create(studentContext, body);
        expect(response.status()).toBe(200);
        const answer = await response.json();
        expect(answer).toMatchObject({
          amount: plan.price_paise,
          currency: "INR",
          keyId: keys?.keyId,
          planName: plan.name,
        });
        expect(JSON.stringify(answer)).not.toContain(secret);

        const payment = await paymentByOrder(admin, answer.orderId);
        expect(payment).toMatchObject({
          user_id: student.id,
          plan_id: plan.id,
          amount_paise: plan.price_paise,
          currency: "INR",
          status: "created",
        });
        // What Razorpay itself holds for that order: the plan's price in INR, matched to
        // our row by the receipt. This is the amount that would be charged.
        const remote = await fetch(
          `https://api.razorpay.com/v1/orders/${answer.orderId}`,
          {
            headers: {
              Authorization: `Basic ${Buffer.from(`${keys?.keyId}:${secret}`).toString("base64")}`,
            },
          },
        );
        expect(remote.status).toBe(200);
        expect(await remote.json()).toMatchObject({
          amount: plan.price_paise,
          currency: "INR",
          receipt: payment?.id,
          status: "created",
        });
        // Nothing is active until a payment is verified (AC-PAY-06).
        expect(await subscriptionsOf(admin, student.id)).toHaveLength(0);
      });
    });
  });

  test.describe("Buy button", () => {
    // The page asks the server for an order; the test hands it one it made in the database.
    async function openWithOrder(mode: string) {
      const order = await insertOrder(admin, student.id, plan);
      const requests: unknown[] = [];
      await page.route("**/api/payments/create-order", async (route) => {
        requests.push(route.request().postDataJSON());
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            orderId: order.orderId,
            amount: plan.price_paise,
            currency: "INR",
            keyId: keys?.keyId,
            planName: plan.name,
          }),
        });
      });
      await page.goto("/subscribe");
      await page.evaluate((m) => {
        (window as unknown as { __rzp: Rzp }).__rzp.mode = m;
      }, mode);
      return { order, requests };
    }
    const buy = () =>
      page.getByRole("button", { name: `Buy ${plan.name}`, exact: true });

    test.afterEach(async () => {
      await page.unrouteAll({ behavior: "ignoreErrors" });
    });

    test("paying activates the plan and the page says so", async () => {
      const { order, requests } = await openWithOrder("pay");
      await expect(page.locator("main")).not.toContainText(
        "Payments are not open yet",
      );
      await buy().click();
      await expect(page.locator("main")).toContainText(
        /Your plan is active until \d{1,2} \w{3,4} \d{4}/,
      );
      // Only the plan id went to the server.
      expect(requests).toEqual([{ planId: plan.id }]);
      expect((await paymentByOrder(admin, order.orderId))?.status).toBe("paid");
      expect(await subscriptionsOf(admin, student.id)).toHaveLength(1);
      // The page's own plan line moved on too.
      await expect(
        page.getByRole("region", { name: "Your subscription" }),
      ).toContainText(/Active until/);
    });

    test("closing Checkout leaves everything as it was (AC-PAY-06)", async () => {
      const { order } = await openWithOrder("dismiss");
      await buy().click();
      // Checkout opened for this order, and closing it brought the button back.
      await expect
        .poll(() =>
          page.evaluate(
            () => (window as unknown as { __rzp: Rzp }).__rzp.opened,
          ),
        )
        .toEqual([{ order_id: order.orderId, amount: plan.price_paise }]);
      await expect(buy()).toBeEnabled();
      await expect(page.locator("main")).not.toContainText("Payment received");
      expect((await paymentByOrder(admin, order.orderId))?.status).toBe(
        "created",
      );
      expect(await subscriptionsOf(admin, student.id)).toHaveLength(0);
    });

    test("a dismissal reported after a payment does not re-enable Buy while activating", async () => {
      await openWithOrder("pay-dismiss");
      await page.route("**/api/payments/verify", async (route) => {
        // Slow enough to look at the page while the plan is being activated.
        await new Promise((resolve) => setTimeout(resolve, 1500));
        await route.continue();
      });
      await buy().click();
      await expect(
        page.getByText("Payment received, activating your plan"),
      ).toBeVisible();
      await expect(buy()).toBeDisabled();
      await expect(page.locator("main")).toContainText(
        "Your plan is active until",
      );
      expect(await subscriptionsOf(admin, student.id)).toHaveLength(1);
    });

    test("Buy cannot be started again from the keyboard while a payment is being activated", async () => {
      const { requests } = await openWithOrder("pay");
      await page.route("**/api/payments/verify", async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        await route.continue();
      });
      await buy().click();
      await expect(
        page.getByText("Payment received, activating your plan"),
      ).toBeVisible();
      // Focus stays on the button (aria-disabled, not disabled), so Enter reaches it.
      await expect(buy()).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page.locator("main")).toContainText(
        "Your plan is active until",
      );
      expect(requests).toHaveLength(1);
      expect(await paymentsOf(admin, student.id)).toHaveLength(1);
    });

    test("a payment that fails says so and activates nothing (AC-PAY-06)", async () => {
      const { order } = await openWithOrder("fail");
      await buy().click();
      await expect(
        page.getByRole("alert").filter({ hasText: "did not go through" }),
      ).toBeVisible();
      expect((await paymentByOrder(admin, order.orderId))?.status).toBe(
        "created",
      );
      expect(await subscriptionsOf(admin, student.id)).toHaveLength(0);
    });

    test("when the confirmation does not get through, Try again repeats it safely", async () => {
      const { order } = await openWithOrder("pay");
      let attempts = 0;
      await page.route("**/api/payments/verify", async (route) => {
        attempts += 1;
        if (attempts === 1) {
          await route.fulfill({
            status: 503,
            contentType: "application/json",
            body: "{}",
          });
        } else {
          await route.continue();
        }
      });
      await buy().click();
      const retry = page.getByRole("button", { name: "Try again" });
      await expect(retry).toBeVisible();
      expect(await subscriptionsOf(admin, student.id)).toHaveLength(0);
      await retry.click();
      await expect(page.locator("main")).toContainText(
        "Your plan is active until",
      );
      expect(attempts).toBe(2);
      expect((await paymentByOrder(admin, order.orderId))?.status).toBe("paid");
      expect(await subscriptionsOf(admin, student.id)).toHaveLength(1);
    });

    test("a reply lost after the server activated the plan is recovered by Try again", async () => {
      const { order } = await openWithOrder("pay");
      let attempts = 0;
      await page.route("**/api/payments/verify", async (route) => {
        attempts += 1;
        if (attempts === 1) {
          // The server does the whole job; the browser never hears back.
          await route.fetch();
          await route.abort("connectionreset");
        } else {
          await route.continue();
        }
      });
      await buy().click();
      const retry = page.getByRole("button", { name: "Try again" });
      await expect(retry).toBeVisible();
      // The plan is already active in the database: only the answer was lost.
      expect((await paymentByOrder(admin, order.orderId))?.status).toBe("paid");
      expect(await subscriptionsOf(admin, student.id)).toHaveLength(1);
      await retry.click();
      await expect(page.locator("main")).toContainText(
        "Your plan is active until",
      );
      expect(attempts).toBe(2);
      expect(await subscriptionsOf(admin, student.id)).toHaveLength(1);
    });

    test("signed out after paying: the payment id is shown, nothing is repeated", async () => {
      await openWithOrder("pay");
      let attempts = 0;
      await page.route("**/api/payments/verify", async (route) => {
        attempts += 1;
        await route.fulfill({
          status: 401,
          contentType: "application/json",
          body: JSON.stringify({ error: "Please log in again to continue." }),
        });
      });
      await buy().click();
      const alert = page
        .getByRole("alert")
        .filter({ hasText: "signed out before your payment" });
      await expect(alert).toBeVisible();
      await expect(alert).toContainText(/pay_e2e_[0-9a-f]+/);
      // "contact us" leads to the contact page (OQ-23).
      await expect(
        alert.getByRole("link", { name: "contact us" }),
      ).toHaveAttribute("href", "/contact");
      await expect(
        page.getByRole("button", { name: "Log in again" }),
      ).toBeVisible();
      expect(attempts).toBe(1);
    });

    test("a confirmation the server refuses shows the payment id and a link to the contact page", async () => {
      await openWithOrder("pay");
      let attempts = 0;
      await page.route("**/api/payments/verify", async (route) => {
        attempts += 1;
        await route.fulfill({
          status: 409,
          contentType: "application/json",
          body: JSON.stringify({ error: "This payment cannot be confirmed." }),
        });
      });
      await buy().click();
      const alert = page
        .getByRole("alert")
        .filter({ hasText: "This payment cannot be confirmed." });
      await expect(alert).toBeVisible();
      await expect(alert).toContainText(
        "If money was taken, keep this payment id",
      );
      await expect(alert).toContainText(/pay_e2e_[0-9a-f]+/);
      await expect(
        alert.getByRole("link", { name: "contact us" }),
      ).toHaveAttribute("href", "/contact");
      // A refusal is final: nothing is repeated.
      expect(attempts).toBe(1);
    });

    test("an error from create-order is shown and no Checkout opens", async () => {
      await page.goto("/subscribe");
      await page.route("**/api/payments/create-order", (route) =>
        route.fulfill({
          status: 502,
          contentType: "application/json",
          body: JSON.stringify({
            error: "We could not reach the payment service. Please try again.",
          }),
        }),
      );
      await buy().click();
      await expect(
        page
          .getByRole("alert")
          .filter({ hasText: "could not reach the payment service" }),
      ).toBeVisible();
      const opened = await page.evaluate(
        () => (window as unknown as { __rzp: Rzp }).__rzp.opened.length,
      );
      expect(opened).toBe(0);
      await expect(buy()).toBeEnabled();
    });
  });

  // Razorpay's own API and a real card are out of reach of this suite: the owner makes
  // one real test-mode payment by hand (DEC-56).
});
