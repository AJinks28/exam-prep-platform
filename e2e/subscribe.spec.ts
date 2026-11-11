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
      page.getByRole("heading", { name: "Plans", exact: true }),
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
