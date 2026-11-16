import { randomBytes } from "node:crypto";
import { runAll } from "./helpers/cleanup";
import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Page,
} from "@playwright/test";
import {
  adminClient,
  EMAIL_DOMAIN,
  EMAIL_PREFIX,
  type Admin,
} from "./helpers/admin";
import { login } from "./helpers/app";
import {
  createUser,
  deleteUser,
  newPassword,
  type TestUser,
} from "./helpers/users";

// The abuse limits of the auth actions (W5-04, DEC-71): failed sign-ins per visitor
// address and per address and email, registrations per address, mail per email. The
// visitor's address is the last entry of X-Forwarded-For (what one trusted proxy adds), so
// each context here sends its own address from the documentation range: a limit is
// then a limit on that "visitor" and on nobody else, and the counters (in the running
// server, kept for up to an hour) never collide with an earlier run's.
// Sign-ins spent from the shared Supabase budget (about 30 per 5 minutes): about 11.
// The tests share fixtures: run the whole file, not one test of it.
const TOO_MANY = "Too many attempts. Please wait a while and try again.";
const hex = () => randomBytes(4).toString("hex");
const newAddress = () => `2001:db8::${hex().slice(0, 4)}:${hex().slice(0, 4)}`;

test.describe("abuse limits", () => {
  let admin: Admin;
  let student: TestUser;
  const contexts: BrowserContext[] = [];

  test.beforeAll(async () => {
    admin = adminClient();
    student = await createUser(admin, { plan: "none" });
  });

  test.afterAll(async () => {
    await runAll([
      ...contexts.map((context) => async () => void (await context.close())),
      async () => student && (await deleteUser(admin, student.id)),
    ]);
  });

  // A browser that reaches the app through "a proxy" that reports this address.
  async function visitor(
    browser: Browser,
    address = newAddress(),
  ): Promise<Page> {
    const context = await browser.newContext({
      extraHTTPHeaders: { "x-forwarded-for": address },
    });
    contexts.push(context);
    return context.newPage();
  }

  const alert = (page: Page) => page.locator("main").getByRole("alert");

  test("five wrong passwords stop that address for that email, with the same message whether or not the account exists", async ({
    browser,
  }) => {
    const one = await visitor(browser);
    for (let i = 1; i <= 5; i += 1) {
      await login(one, { email: student.email, password: newPassword() });
      await expect(
        alert(one).filter({ hasText: "Incorrect email or password." }),
        `attempt ${i}`,
      ).toBeVisible();
    }
    // The sixth is refused before Supabase is asked, and so is the right password.
    await login(one, { email: student.email, password: newPassword() });
    await expect(alert(one).filter({ hasText: TOO_MANY })).toBeVisible();
    await login(one, { email: student.email, password: student.password });
    await expect(alert(one).filter({ hasText: TOO_MANY })).toBeVisible();
    await expect(one).toHaveURL(/\/login/);

    // The account's owner on another address is not locked out.
    const owner = await visitor(browser);
    await login(owner, student);
    await owner.waitForURL(/\/dashboard$/);

    // An address with no account at all is stopped after the same five, with the same words.
    const ghost = `${EMAIL_PREFIX}ghost-${hex()}${EMAIL_DOMAIN}`;
    const other = await visitor(browser);
    for (let i = 1; i <= 5; i += 1) {
      await login(other, { email: ghost, password: newPassword() });
      await expect(
        alert(other).filter({ hasText: "Incorrect email or password." }),
        `unknown address, attempt ${i}`,
      ).toBeVisible();
    }
    await login(other, { email: ghost, password: newPassword() });
    await expect(alert(other).filter({ hasText: TOO_MANY })).toBeVisible();
  });

  test("a right password is never counted: many sign-ins in a row are not stopped", async ({
    browser,
  }) => {
    const page = await visitor(browser);
    for (let i = 0; i < 2; i += 1) {
      await login(page, student);
      await page.waitForURL(/\/dashboard$/);
      await page.context().clearCookies();
    }
  });

  test("password reset: three requests per email an hour, then refused, for an address that has no account too", async ({
    browser,
  }) => {
    const page = await visitor(browser);
    const email = `${EMAIL_PREFIX}ghost-${hex()}${EMAIL_DOMAIN}`;
    for (let i = 1; i <= 3; i += 1) {
      await page.goto("/forgot-password");
      await page.getByLabel("Email", { exact: true }).fill(email);
      await page.getByRole("button", { name: /send|reset/i }).click();
      await expect(
        page.getByText("Check your email"),
        `request ${i}`,
      ).toBeVisible();
    }
    await page.goto("/forgot-password");
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.getByRole("button", { name: /send|reset/i }).click();
    await expect(alert(page).filter({ hasText: TOO_MANY })).toBeVisible();
    // Another email from the same address is still served.
    await page.goto("/forgot-password");
    await page
      .getByLabel("Email", { exact: true })
      .fill(`${EMAIL_PREFIX}ghost-${hex()}${EMAIL_DOMAIN}`);
    await page.getByRole("button", { name: /send|reset/i }).click();
    await expect(page.getByText("Check your email")).toBeVisible();
  });

  test("registration: 60 attempts per address an hour, the 61st is refused before anything is read", async ({
    browser,
  }) => {
    const page = await visitor(browser);
    await page.goto("/register");
    const submit = page.getByRole("button", { name: "Create account" });
    // Empty forms: they are counted, and they never reach Supabase.
    for (let i = 1; i <= 60; i += 1) {
      await Promise.all([
        page.waitForResponse(
          (response) =>
            response.request().method() === "POST" &&
            new URL(response.url()).pathname === "/register",
        ),
        submit.click(),
      ]);
    }
    await expect(
      page.getByText("Please fix the highlighted fields."),
    ).toBeVisible();
    await Promise.all([
      page.waitForResponse(
        (response) =>
          response.request().method() === "POST" &&
          new URL(response.url()).pathname === "/register",
      ),
      submit.click(),
    ]);
    await expect(page.getByText(TOO_MANY)).toBeVisible();
    // Another address is not affected.
    const fresh = await visitor(browser);
    await fresh.goto("/register");
    await fresh.getByRole("button", { name: "Create account" }).click();
    await expect(
      fresh.getByText("Please fix the highlighted fields."),
    ).toBeVisible();
  });
});
