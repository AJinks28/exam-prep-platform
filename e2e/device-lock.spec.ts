import { runAll } from "./helpers/cleanup";
import { expect, test, type Page } from "@playwright/test";
import { adminClient, type Admin } from "./helpers/admin";
import { loginAndLand, logout, openSession } from "./helpers/app";
import {
  createUser,
  deleteUser,
  newPassword,
  recoveryLink,
  type TestUser,
} from "./helpers/users";

// The single-device lock (section 10.3, DEC-27): one active device per student, enforced
// on every request by requireUser(), not by the lifetime of a token. This is the test
// matrix the approach document asks for, one context per "device" (its own cookies).
const NOTICE =
  "You were signed out because your account was used on another device.";

async function expectBounced(page: Page, path = "/practice") {
  await page.goto(path);
  await expect(page).toHaveURL(/\/login\?reason=other-device/);
  await expect(page.getByText(NOTICE)).toBeVisible();
}

test.describe("single-device lock", () => {
  let admin: Admin;
  const made: string[] = [];

  // Practice starts only once a subject is chosen (DEC-84): any subject will do, the
  // action is refused for the replaced device before it starts anything.
  async function chooseSubject(page: Page) {
    await page.getByLabel("Subject").selectOption({ index: 1 });
  }

  async function makeUser(
    options?: Parameters<typeof createUser>[1],
  ): Promise<TestUser> {
    const user = await createUser(admin, options);
    made.push(user.id);
    return user;
  }

  test.beforeAll(() => {
    admin = adminClient();
  });

  test.afterAll(async () => {
    await runAll(made.map((id) => () => deleteUser(admin, id)));
  });

  test("a second login signs the first device out on its next page; the second keeps working", async ({
    browser,
  }) => {
    const student = await makeUser();
    const a = await openSession(browser, student);
    await a.page.goto("/practice");
    await expect(a.page).toHaveURL(/\/practice$/);

    const b = await openSession(browser, student);
    await expectBounced(a.page);
    await b.page.goto("/practice");
    await expect(b.page).toHaveURL(/\/practice$/);
    await a.context.close();
    await b.context.close();
  });

  test("the newest login always wins, also after logging out and in again", async ({
    browser,
  }) => {
    const student = await makeUser();
    const a = await openSession(browser, student);
    const b = await openSession(browser, student);
    await expectBounced(a.page);

    // B logs out and in again: still the only device.
    await logout(b.page);
    await loginAndLand(b.page, student);
    await b.page.goto("/tests");
    await expect(b.page).toHaveURL(/\/tests$/);

    // A logs in again: now B is the one that is signed out.
    await loginAndLand(a.page, student);
    await a.page.goto("/tests");
    await expect(a.page).toHaveURL(/\/tests$/);
    await expectBounced(b.page, "/tests");
    await a.context.close();
    await b.context.close();
  });

  test("several tabs of one browser are one device", async ({ browser }) => {
    const student = await makeUser();
    const { context, page } = await openSession(browser, student);
    const second = await context.newPage();
    await second.goto("/practice");
    await expect(second).toHaveURL(/\/practice$/);
    await page.goto("/tests");
    await expect(page).toHaveURL(/\/tests$/);
    await second.goto("/bookmarks");
    await expect(second).toHaveURL(/\/bookmarks$/);
    await context.close();
  });

  test("a deleted device cookie signs the browser out", async ({ browser }) => {
    const student = await makeUser();
    const { context, page } = await openSession(browser, student);
    await context.clearCookies({ name: "dsid" });
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login/);
    await context.close();
  });

  test("an admin can be logged in on two browsers", async ({ browser }) => {
    const boss = await makeUser({ role: "admin", label: "admin" });
    const a = await openSession(browser, boss);
    const b = await openSession(browser, boss);
    for (const { page } of [a, b]) {
      await page.goto("/admin");
      await expect(page).toHaveURL(/\/admin$/);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(
        "Admin console",
      );
    }
    await a.context.close();
    await b.context.close();
  });

  test("a password reset ends the sessions that were open", async ({
    browser,
  }) => {
    const student = await makeUser();
    const a = await openSession(browser, student);
    await a.page.goto("/practice");
    await expect(a.page).toHaveURL(/\/practice$/);

    const link = await recoveryLink(admin, student.email);
    const other = await browser.newContext();
    const reset = await other.newPage();
    await reset.goto(link);
    const fresh = newPassword();
    await reset.getByLabel("New password", { exact: true }).fill(fresh);
    await reset.getByLabel("Confirm new password", { exact: true }).fill(fresh);
    await reset.getByRole("button", { name: "Set new password" }).click();
    await expect(
      reset.getByText("Password updated. Log in with your new password."),
    ).toBeVisible();

    await a.page.goto("/practice");
    await expect(a.page).toHaveURL(/\/login/);
    await other.close();
    await a.context.close();
  });

  test("the lock holds for actions as well as pages", async ({ browser }) => {
    const student = await makeUser();
    const a = await openSession(browser, student);
    await a.page.goto("/practice");
    await chooseSubject(a.page);
    const start = a.page.getByRole("button", { name: /^Start/ });
    await expect(start).toBeVisible();

    // Another device logs in while A still has the form open.
    const b = await openSession(browser, student);
    await start.click();
    // Straight to the login page with the reason, at the right address, and signed out.
    await expect(a.page).toHaveURL(/\/login\?reason=other-device$/);
    await expect(a.page.getByText(NOTICE)).toBeVisible();
    await a.page.goto("/dashboard");
    await expect(a.page).toHaveURL(/\/login/);
    await a.context.close();
    await b.context.close();
  });

  // Was a known bug (RISK-25): a Server Action that found the device replaced left the
  // browser on /auth/signout, and a login from there was refused (405, "Something went
  // wrong"). requireUser() now signs out in place and goes straight to /login.
  test("a student signed out by an action can log in again straight away", async ({
    browser,
  }) => {
    const student = await makeUser();
    const a = await openSession(browser, student);
    await a.page.goto("/practice");
    await chooseSubject(a.page);
    const b = await openSession(browser, student);
    await a.page.getByRole("button", { name: /^Start/ }).click();
    await expect(a.page.getByText(NOTICE)).toBeVisible();
    await expect(a.page).toHaveURL(/\/login\?reason=other-device$/);

    // No reload: the form is used as it stands.
    await a.page.getByLabel("Email", { exact: true }).fill(student.email);
    await a.page.getByLabel("Password", { exact: true }).fill(student.password);
    await a.page.getByRole("button", { name: "Log in" }).click();
    await expect(a.page).toHaveURL(/\/dashboard$/);
    await expect(a.page.getByRole("heading", { level: 1 })).toHaveText(
      `Hello, ${student.name}`,
    );

    // And the lock still works: B, the device that was replaced by this login, is out.
    await expectBounced(b.page);
    await a.context.close();
    await b.context.close();
  });

  test("a session whose account was deleted ends on the login page, from a page and from an action", async ({
    browser,
  }) => {
    const student = await makeUser();
    const a = await openSession(browser, student);
    await a.page.goto("/practice");
    await chooseSubject(a.page);
    await expect(a.page.getByRole("button", { name: /^Start/ })).toBeVisible();

    // The account goes while the browser still holds a valid token.
    await deleteUser(admin, student.id);
    made.splice(made.indexOf(student.id), 1); // already gone: nothing to clean up

    // From an action: a clean login page, no error page, and the form can be used.
    await a.page.getByRole("button", { name: /^Start/ }).click();
    await expect(a.page).toHaveURL(/\/login$/);
    await expect(a.page.getByRole("button", { name: "Log in" })).toBeVisible();
    await expect(a.page.getByText("Something went wrong")).toHaveCount(0);
    // Whichever way it got here, no session or device cookie is left behind.
    const left = (await a.context.cookies()).filter((c) =>
      /^sb-|^dsid$/.test(c.name),
    );
    expect(left.map((c) => c.name)).toEqual([]);
    // From a page: the same.
    await a.page.goto("/dashboard");
    await expect(a.page).toHaveURL(/\/login/);
    await a.context.close();
  });
});
