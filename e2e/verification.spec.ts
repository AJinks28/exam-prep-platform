import { runAll } from "./helpers/cleanup";
import { expect, test } from "@playwright/test";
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

// The email verification path (AC-AUTH-02, AC-AUTH-03, AC-AUTH-08), with the link made
// by the admin API because custom SMTP does not exist yet (OQ-15). It is the same
// /auth/confirm route a real email would open. Not covered: a real email arriving
// (needs SMTP) and the "Resend verification email" answer (it asks Supabase to send mail,
// which is rate limited and would spend the project's email allowance in every run).
// The tests run in order and share fixtures: run the whole file, not one test of it.
test.describe("email verification", () => {
  let admin: Admin;
  let confirmed: TestUser;
  const pending = {
    id: "",
    email: `${EMAIL_PREFIX}unverified-${Math.random().toString(16).slice(2, 10)}${EMAIL_DOMAIN}`,
    password: newPassword(),
    mobile: `+9190000${String(10_000 + Math.floor(Math.random() * 90_000))}`,
  };
  let hashedToken = "";

  test.beforeAll(async () => {
    admin = adminClient();
    confirmed = await createUser(admin, { plan: "none" });
    // An account the way sign-up leaves it: the address is not confirmed yet.
    const { data, error } = await admin.auth.admin.generateLink({
      type: "signup",
      email: pending.email,
      password: pending.password,
      options: {
        data: { full_name: "E2E unverified", mobile: pending.mobile },
      },
    });
    if (error) throw new Error(`creating an unverified user: ${error.code}`);
    pending.id = data.user.id;
    hashedToken = data.properties.hashed_token;
  });

  test.afterAll(async () => {
    await runAll([
      async () => {
        if (pending.id) await deleteUser(admin, pending.id);
      },
      async () => confirmed && (await deleteUser(admin, confirmed.id)),
    ]);
  });

  test("sign-up leaves a student profile with the mobile number from the form (AC-AUTH-08)", async () => {
    const { data, error } = await admin
      .from("profiles")
      .select("role, mobile, full_name")
      .eq("id", pending.id)
      .single();
    expect(error).toBeNull();
    expect(data).toEqual({
      role: "student",
      mobile: pending.mobile,
      full_name: "E2E unverified",
    });
    const { data: auth } = await admin.auth.admin.getUserById(pending.id);
    expect(auth.user?.email_confirmed_at ?? null).toBeNull();
  });

  test("an unverified address cannot log in, and the message says why and offers a new email (AC-AUTH-02)", async ({
    page,
  }) => {
    await login(page, pending);
    const alert = page
      .locator("main")
      .getByRole("alert")
      .filter({ hasText: "Your email is not verified yet" });
    await expect(alert).toContainText(
      "Open the verification link we emailed you, then log in.",
    );
    await expect(
      page.getByRole("button", { name: "Resend verification email" }),
    ).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
    // Not signed in: a protected page still sends the visitor to log in.
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login/);
  });

  test("a wrong password on an unverified account is only a wrong password: it does not say the address is unverified", async ({
    page,
  }) => {
    // Supabase checks the password before the confirmation. If it did not, the answer
    // would tell anyone whether an address has a sign-up waiting, and the abuse limits
    // (which treat "unverified" as proof of a right password) could be gamed.
    await login(page, { email: pending.email, password: newPassword() });
    const main = page.locator("main");
    await expect(
      main
        .getByRole("alert")
        .filter({ hasText: "Incorrect email or password." }),
    ).toBeVisible();
    await expect(main.getByText("Your email is not verified yet")).toHaveCount(
      0,
    );
    await expect(
      page.getByRole("button", { name: "Resend verification email" }),
    ).toHaveCount(0);
  });

  test("an ordinary wrong password says so and does not offer a new verification email", async ({
    page,
  }) => {
    // A generated password that is not the user's (never a literal in the repository).
    await login(page, { email: confirmed.email, password: newPassword() });
    await expect(
      page
        .locator("main")
        .getByRole("alert")
        .filter({ hasText: "Incorrect email or password." }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Resend verification email" }),
    ).toHaveCount(0);
  });

  test("the verification link confirms the account and leads to login, where it now works (AC-AUTH-03)", async ({
    page,
  }) => {
    await page.goto(`/auth/confirm?token_hash=${hashedToken}&type=email`);
    await expect(page).toHaveURL(/\/login\?verified=1/);
    await expect(
      page.getByText("Email verified. You can log in now."),
    ).toBeVisible();
    const { data: auth } = await admin.auth.admin.getUserById(pending.id);
    expect(auth.user?.email_confirmed_at).toBeTruthy();

    await login(page, pending);
    await page.waitForURL(/\/dashboard$/);
    await expect(page.getByRole("heading", { name: /^Hello,/ })).toBeVisible();
  });

  test("the same link used again, and links that are not ours, are refused", async ({
    browser,
  }) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto(`/auth/confirm?token_hash=${hashedToken}&type=email`);
    await expect(page).toHaveURL(/\/login\?error=link-expired/);
    await expect(
      page.getByText(
        "That link has expired or was already used. Request a new one.",
      ),
    ).toBeVisible();

    for (const query of [
      "type=email",
      "token_hash=abc&type=magiclink",
      "token_hash=abc&type=signup",
    ]) {
      await page.goto(`/auth/confirm?${query}`);
      await expect(page, query).toHaveURL(/\/login\?error=invalid-link/);
      await expect(page.getByText("That link is not valid.")).toBeVisible();
    }
    await context.close();
  });
});
