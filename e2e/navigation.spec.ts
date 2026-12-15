import { runAll } from "./helpers/cleanup";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { adminClient, type Admin } from "./helpers/admin";
import { login } from "./helpers/app";
import { createUser, deleteUser, type TestUser } from "./helpers/users";

// Where each kind of user lands and what the student header offers them: an admin has no
// student dashboard (no plan, no numbers), so login and /dashboard lead to the console and
// the student pages they may open show a way back; a student can reach the plans page
// while a plan is still running, which is how a renewal starts (AC-PAY-07).
// The tests run in order and share the two logins (the sign-in limit is per IP): run the
// whole file, not one test of it.
test.describe("landing and header", () => {
  let admin: Admin;
  let student: TestUser;
  let adminUser: TestUser;
  let studentContext: BrowserContext;
  let adminContext: BrowserContext;
  let studentPage: Page;
  let adminPage: Page;

  test.beforeAll(async ({ browser }) => {
    admin = adminClient();
    student = await createUser(admin, { plan: "active" });
    adminUser = await createUser(admin, { role: "admin" });
    studentContext = await browser.newContext();
    adminContext = await browser.newContext();
    studentPage = await studentContext.newPage();
    adminPage = await adminContext.newPage();
  });

  test.afterAll(async () => {
    await runAll([
      async () => void (await studentContext?.close()),
      async () => void (await adminContext?.close()),
      async () => student && (await deleteUser(admin, student.id)),
      async () => adminUser && (await deleteUser(admin, adminUser.id)),
    ]);
  });

  test("an admin who logs in lands on the console, a student on the dashboard", async () => {
    await login(adminPage, adminUser);
    await adminPage.waitForURL(/\/admin$/);
    await expect(adminPage.getByRole("heading", { level: 1 })).toBeVisible();

    await login(studentPage, student);
    await studentPage.waitForURL(/\/dashboard$/);
    await expect(
      studentPage.getByRole("heading", { name: /^Hello,/ }),
    ).toBeVisible();
  });

  test("an admin who opens the student dashboard is sent to the console", async () => {
    await adminPage.goto("/dashboard");
    await expect(adminPage).toHaveURL(/\/admin$/);
    await expect(adminPage.getByText("You do not have a plan yet")).toHaveCount(
      0,
    );
  });

  test("an admin on a student page has a way back and nothing to buy", async () => {
    for (const path of ["/practice", "/tests", "/bookmarks", "/subscribe"]) {
      await adminPage.goto(path);
      const nav = adminPage.getByRole("navigation", { name: "Student" });
      await expect(
        nav.getByRole("link", { name: "Admin console" }),
        path,
      ).toHaveAttribute("href", "/admin");
      await expect(
        nav.getByRole("link", { name: "Pricing & Referral" }),
        path,
      ).toHaveCount(0);
    }
    await adminPage
      .getByRole("navigation", { name: "Student" })
      .getByRole("link", { name: "Admin console" })
      .click();
    await expect(adminPage).toHaveURL(/\/admin$/);
  });

  test("a student's header has Plans, reaches the plans page while a plan is running, and has no admin link", async () => {
    await studentPage.goto("/dashboard");
    const nav = studentPage.getByRole("navigation", { name: "Student" });
    await expect(nav.getByRole("link", { name: "Admin console" })).toHaveCount(
      0,
    );
    await nav.getByRole("link", { name: "Pricing & Referral" }).click();
    await expect(studentPage).toHaveURL(/\/subscribe$/);
    // The plan is active, and the plans are there to buy again.
    await expect(studentPage.locator("main")).toContainText(/Active until/);
    await expect(
      studentPage.getByRole("heading", { name: "Available plans" }),
    ).toBeVisible();
  });

  test("the header fits a phone: nothing makes the page scroll sideways", async () => {
    for (const [who, page] of [
      ["student", studentPage],
      ["admin", adminPage],
    ] as const) {
      for (const width of [320, 360, 375, 390]) {
        await page.setViewportSize({ width, height: 800 });
        await page.goto("/practice");
        await page.getByRole("navigation", { name: "Student" }).waitFor();
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        );
        expect(overflow, `${who} at ${width}px`).toBeLessThanOrEqual(0);
      }
      await page.setViewportSize({ width: 1280, height: 720 });
    }
  });

  test("a destination the visitor was heading for still wins over the home page", async ({
    browser,
  }) => {
    const context = await browser.newContext();
    try {
      const page = await context.newPage();
      await page.goto("/login?next=%2Fsubscribe");
      await page.getByLabel("Email", { exact: true }).fill(adminUser.email);
      await page
        .getByLabel("Password", { exact: true })
        .fill(adminUser.password);
      await page.getByRole("button", { name: "Log in" }).click();
      await page.waitForURL(/\/subscribe$/);
    } finally {
      await context.close();
    }
  });
});
