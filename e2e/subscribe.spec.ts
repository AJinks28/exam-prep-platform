import { runAll } from "./helpers/cleanup";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { adminClient, type Admin } from "./helpers/admin";
import { openSession } from "./helpers/app";
import { checkoutKeys } from "./helpers/payments";
import {
  createUser,
  deleteUser,
  setPlan,
  type TestUser,
} from "./helpers/users";

// The plans page (W4-01): what each kind of visitor sees, and that nothing on it can
// pay without Razorpay keys (the Buy button is disabled then). One student and one admin, one
// login each (the sign-in rate limit is per IP); the student's plan is switched
// between tests.
test.describe("plans page", () => {
  let admin: Admin;
  let student: TestUser;
  let adminUser: TestUser;
  let studentContext: BrowserContext;
  let adminContext: BrowserContext;
  let page: Page;
  let adminPage: Page;
  let plans: { name: string; price_paise: number }[];

  test.beforeAll(async ({ browser }) => {
    admin = adminClient();
    const { data, error } = await admin
      .from("plans")
      .select("name, price_paise")
      .eq("is_active", true);
    if (error || !data || data.length === 0) {
      throw new Error("no active plans (run supabase/seed.sql first)");
    }
    plans = data;
    student = await createUser(admin, { plan: "none" });
    adminUser = await createUser(admin, { role: "admin" });
    ({ context: studentContext, page } = await openSession(browser, student));
    ({ context: adminContext, page: adminPage } = await openSession(
      browser,
      adminUser,
    ));
  });

  test.afterAll(async () => {
    await runAll([
      async () => void (await studentContext?.close()),
      async () => void (await adminContext?.close()),
      async () => student && (await deleteUser(admin, student.id)),
      async () => adminUser && (await deleteUser(admin, adminUser.id)),
    ]);
  });

  test("a visitor who is not logged in is sent to log in", async ({
    browser,
  }) => {
    const context = await browser.newContext();
    try {
      const anonymous = await context.newPage();
      await anonymous.goto("/subscribe");
      await expect(anonymous).toHaveURL(/\/login\?next=%2Fsubscribe/);
    } finally {
      await context.close();
    }
  });

  test("a student without a plan sees every active plan, each with its own Buy button", async () => {
    await setPlan(admin, student.id, "none");
    await page.goto("/subscribe");
    const main = page.locator("main");
    await expect(main).toContainText("You do not have a plan yet");
    for (const plan of plans) {
      await expect(main).toContainText(plan.name);
      // Plan prices in the seed are whole rupees.
      await expect(main).toContainText(
        `₹${(plan.price_paise / 100).toLocaleString("en-IN")}`,
      );
    }
    // Buy works only when the Razorpay keys are configured (W4-02); without them the
    // buttons are disabled and the page says payments are not open. Either way each
    // button names its plan, so a list of buttons is not four identical "Buy".
    if (checkoutKeys()) {
      await expect(main).not.toContainText("Payments are not open yet");
    } else {
      await expect(main).toContainText("Payments are not open yet");
    }
    const buy = main.getByRole("button", { name: /^Buy / });
    await expect(buy).toHaveCount(plans.length);
    for (const plan of plans) {
      const button = main.getByRole("button", {
        name: `Buy ${plan.name}`,
        exact: true,
      });
      if (checkoutKeys()) await expect(button).toBeEnabled();
      else await expect(button).toBeDisabled();
    }
  });

  test("a student with an active plan sees when it ends", async () => {
    await setPlan(admin, student.id, "active");
    await page.goto("/subscribe");
    await expect(page.locator("main")).toContainText(
      /Active until \d{1,2} \w{3,4} \d{4}/,
    );
  });

  test("a student whose plan ended sees that, and can still see the plans", async () => {
    await setPlan(admin, student.id, "expired");
    await page.goto("/subscribe");
    const main = page.locator("main");
    await expect(main).toContainText(
      /Your plan ended on \d{1,2} \w{3,4} \d{4}/,
    );
    await expect(main).toContainText(plans[0].name);
  });

  test("the plan prompt of a gated page leads here", async () => {
    await setPlan(admin, student.id, "none");
    await page.goto("/practice");
    await page.getByRole("link", { name: "See the plans" }).click();
    await expect(page).toHaveURL(/\/subscribe$/);
    await expect(
      page.getByRole("heading", { name: "Pricing & Referral", exact: true }),
    ).toBeVisible();
  });

  test("an admin is pointed back to the console and is offered no plan", async () => {
    await adminPage.goto("/subscribe");
    const main = adminPage.locator("main");
    await expect(main).toContainText("Admin accounts do not buy plans");
    await expect(main.getByRole("button", { name: "Buy" })).toHaveCount(0);
    await main.getByRole("link", { name: "Back to the admin console" }).click();
    await expect(adminPage).toHaveURL(/\/admin$/);
  });
});

// DEC-74: a plan that can be bought once per person. A student who has it sees the
// message in place of the Buy button; a student who does not still sees the button. One
// plan made for the test (named "E2E ...", so a sweep removes it if the run is killed) and
// the buyer's payment and subscription on it, removed in afterAll.
test.describe("a plan that can be bought once per person", () => {
  let admin: Admin;
  let buyer: TestUser;
  let newcomer: TestUser;
  let buyerContext: BrowserContext;
  let newcomerContext: BrowserContext;
  let buyerPage: Page;
  let newcomerPage: Page;
  let planId: string;
  const planName = `E2E once ${Math.random().toString(16).slice(2, 8)}`;

  test.beforeAll(async ({ browser }) => {
    admin = adminClient();
    buyer = await createUser(admin, { plan: "none", label: "buyer" });
    newcomer = await createUser(admin, { plan: "none", label: "newcomer" });
    const { data: plan, error } = await admin
      .from("plans")
      .insert({
        name: planName,
        price_paise: 100,
        duration_days: 7,
        one_per_student: true,
        display_order: 99,
      })
      .select("id")
      .single();
    if (error) throw new Error(`creating a plan: ${error.code}`);
    planId = plan.id;
    const { data: payment, error: payError } = await admin
      .from("payments")
      .insert({
        user_id: buyer.id,
        plan_id: planId,
        razorpay_order_id: `e2e_once_${Math.random().toString(16).slice(2, 12)}`,
        amount_paise: 100,
        status: "paid",
        paid_at: new Date().toISOString(),
      })
      .select("id")
      .single();
    if (payError) throw new Error(`creating a payment: ${payError.code}`);
    const { error: subError } = await admin.from("subscriptions").insert({
      user_id: buyer.id,
      plan_id: planId,
      payment_id: payment.id,
      status: "active",
      starts_at: new Date(Date.now() - 86_400_000).toISOString(),
      ends_at: new Date(Date.now() + 6 * 86_400_000).toISOString(),
    });
    if (subError) throw new Error(`creating a subscription: ${subError.code}`);
    ({ context: buyerContext, page: buyerPage } = await openSession(
      browser,
      buyer,
    ));
    ({ context: newcomerContext, page: newcomerPage } = await openSession(
      browser,
      newcomer,
    ));
  });

  // The payment and the subscription go first: neither cascades from the plan or the user.
  async function removePlanRows(table: "subscriptions" | "payments") {
    if (!planId) return;
    const { error } = await admin.from(table).delete().eq("plan_id", planId);
    if (error) throw new Error(`removing ${table}: ${error.code}`);
  }

  test.afterAll(async () => {
    await runAll([
      async () => void (await buyerContext?.close()),
      async () => void (await newcomerContext?.close()),
      async () => removePlanRows("subscriptions"),
      async () => removePlanRows("payments"),
      async () => buyer && (await deleteUser(admin, buyer.id)),
      async () => newcomer && (await deleteUser(admin, newcomer.id)),
      async () => {
        if (!planId) return;
        const { error } = await admin.from("plans").delete().eq("id", planId);
        if (error) throw new Error(`removing the plan: ${error.code}`);
      },
    ]);
  });

  // Inside the list of plans only: the page has other lists (the menu) that are not plans.
  const plansList = (page: Page) =>
    page.getByRole("region", { name: "Available plans" }).getByRole("listitem");
  const card = (page: Page) => plansList(page).filter({ hasText: planName });

  test("the student who has it sees the message and no Buy button on that plan", async () => {
    await buyerPage.goto("/subscribe");
    const plan = card(buyerPage);
    await expect(plan).toContainText(
      "You have already bought this plan. It can be bought once per student.",
    );
    await expect(plan.getByRole("button")).toHaveCount(0);
  });

  test("another student still sees the Buy button and no message on it", async () => {
    await newcomerPage.goto("/subscribe");
    const plan = card(newcomerPage);
    await expect(plan.getByRole("button")).toHaveCount(1);
    await expect(plan).not.toContainText("already bought");
  });

  test("the message is on that plan only: a plan that is not bought-once is unchanged for the buyer", async () => {
    await buyerPage.goto("/subscribe");
    const others = plansList(buyerPage).filter({ hasNotText: planName });
    const total = await others.count();
    expect(total).toBeGreaterThan(0);
    // Every other plan keeps its button (the seeded plans can be bought again).
    await expect(
      others.filter({ has: buyerPage.getByRole("button") }),
    ).toHaveCount(total);
    await expect(buyerPage.getByText("already bought")).toHaveCount(1);
  });
});
