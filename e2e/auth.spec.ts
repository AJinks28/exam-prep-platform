import { runAll } from "./helpers/cleanup";
import { expect, test } from "@playwright/test";
import { adminClient, type Admin } from "./helpers/admin";
import { loginAndLand, login, logout } from "./helpers/app";
import {
  createUser,
  deleteUser,
  newPassword,
  recoveryLink,
  type TestUser,
} from "./helpers/users";

// Sign-in, sign-out, the route guards and the password reset (W1-06, AC-AUTH-*).
// Registration needs a real mailbox (the email sender does not exist yet), so it is
// covered only as far as the form's own validation.
test.describe("auth", () => {
  let admin: Admin;
  const made: string[] = [];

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

  test("a student logs in, sees their dashboard and logs out", async ({
    page,
  }) => {
    const student = await makeUser();
    await loginAndLand(page, student);
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      `Hello, ${student.name}`,
    );

    await logout(page);
    // Logged out means logged out: the protected page sends them to log in again.
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login\?next=%2Fdashboard/);
  });

  test("a wrong password and an unknown address get the same message", async ({
    page,
  }) => {
    const student = await makeUser();
    await login(page, { email: student.email, password: newPassword() });
    await expect(page.getByText("Incorrect email or password.")).toBeVisible();
    await expect(page).toHaveURL(/\/login/);

    // No hint about which accounts exist.
    await login(page, {
      email: "e2e-nobody-at-all@example.test",
      password: newPassword(),
    });
    await expect(page.getByText("Incorrect email or password.")).toBeVisible();
  });

  test("every protected area sends a visitor who is not logged in to log in", async ({
    page,
  }) => {
    const id = "0fdce553-9add-4088-8a7a-68634290acff";
    for (const path of [
      "/dashboard",
      "/practice",
      "/tests",
      `/tests/${id}`,
      `/attempts/${id}`,
      `/results/${id}`,
      "/bookmarks",
      "/admin",
      "/admin/tests",
      "/admin/reports",
    ]) {
      await page.goto(path);
      await expect(page, path).toHaveURL(/\/login\?next=/);
    }
  });

  test("a student cannot open the admin area, an admin can", async ({
    page,
    browser,
  }) => {
    const student = await makeUser({ label: "student" });
    await loginAndLand(page, student);
    for (const path of ["/admin", "/admin/tests", "/admin/reports"]) {
      await page.goto(path);
      await expect(page, path).toHaveURL(/\/dashboard$/);
    }

    const boss = await makeUser({ role: "admin", label: "admin" });
    const context = await browser.newContext();
    const adminPage = await context.newPage();
    await loginAndLand(adminPage, boss);
    await adminPage.goto("/admin");
    await expect(adminPage.getByRole("heading", { level: 1 })).toHaveText(
      "Admin console",
    );
    await context.close();
  });

  test("a reset link sets a new password, works once, and the old password stops working", async ({
    page,
    browser,
  }) => {
    const student = await makeUser();
    const link = await recoveryLink(admin, student.email);

    await page.goto(link);
    await expect(page).toHaveURL(/\/reset-password/);
    const fresh = newPassword();
    await page.getByLabel("New password", { exact: true }).fill(fresh);
    await page.getByLabel("Confirm new password", { exact: true }).fill(fresh);
    await page.getByRole("button", { name: "Set new password" }).click();
    await expect(
      page.getByText("Password updated. Log in with your new password."),
    ).toBeVisible();

    await loginAndLand(page, { email: student.email, password: fresh });
    await expect(page).toHaveURL(/\/dashboard$/);

    const other = await browser.newContext();
    const otherPage = await other.newPage();
    // The old password no longer works.
    await login(otherPage, student);
    await expect(
      otherPage.getByText("Incorrect email or password."),
    ).toBeVisible();
    // The same link a second time is refused.
    await otherPage.goto(link);
    await expect(
      otherPage.getByText(
        "That link has expired or was already used. Request a new one.",
      ),
    ).toBeVisible();
    await other.close();
  });

  test("the registration form refuses bad input", async ({ page }) => {
    await page.goto("/register");
    await page.getByLabel("Full name", { exact: true }).fill("A");
    await page.getByLabel("Email", { exact: true }).fill("not-an-email");
    await page.getByLabel("Mobile number", { exact: true }).fill("123");
    await page.getByLabel("Password", { exact: true }).fill("short");
    await page
      .getByLabel("Confirm password", { exact: true })
      .fill("different");
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(
      page.getByText("Please fix the highlighted fields."),
    ).toBeVisible();
    await expect(page.getByText("Enter your college name.")).toBeVisible();
    await expect(page.getByText("Enter your city.")).toBeVisible();
    await expect(page.getByText("Choose your state.")).toBeVisible();
    await expect(page).toHaveURL(/\/register/);
  });

  // DEC-72. Nothing here is accepted by the server, so no account is made and nothing is
  // sent to Supabase (validation fails first).
  test("registration asks for college, city and state, and the server holds the list of states", async ({
    page,
  }) => {
    await page.goto("/register");
    const state = page.getByLabel("State", { exact: true });
    await expect(
      page.getByLabel("College name", { exact: true }),
    ).toBeVisible();
    await expect(page.getByLabel("City", { exact: true })).toBeVisible();
    // The empty choice, the 28 states and the 8 union territories.
    await expect(state.locator("option")).toHaveCount(37);
    for (const name of ["Maharashtra", "Delhi", "Ladakh"]) {
      await expect(state.locator("option", { hasText: name })).toHaveCount(1);
    }

    const suffix = Math.random().toString(16).slice(2, 10);
    await page.getByLabel("Full name", { exact: true }).fill("State Tester");
    await page
      .getByLabel("Email", { exact: true })
      .fill(`e2e-state-${suffix}@example.test`);
    await page.getByLabel("Mobile number", { exact: true }).fill("9000012346");
    await page
      .getByLabel("College name", { exact: true })
      .fill("State College of Pharmacy");
    await page.getByLabel("City", { exact: true }).fill("Pune");
    await page.getByLabel("Password", { exact: true }).fill("password-1234");
    await page
      .getByLabel("Confirm password", { exact: true })
      .fill("password-1234");
    await page.getByRole("checkbox", { name: /I accept the/ }).check();
    // A value that is not in the list, put into the select from the page: only the
    // server can refuse it.
    await state.evaluate((element) => {
      const select = element as HTMLSelectElement;
      const option = document.createElement("option");
      option.value = "Atlantis";
      option.text = "Atlantis";
      select.add(option);
      select.value = "Atlantis";
    });
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByText("Choose your state.")).toBeVisible();
    // The state alone is refused: the other fields were fine.
    await expect(page.getByText("Enter your college name.")).toHaveCount(0);
    await expect(page.getByText("Enter your city.")).toHaveCount(0);
    await expect(page.getByText("Enter a valid email address.")).toHaveCount(0);
    await expect(page.getByText("Check your email")).toHaveCount(0);
  });

  // OQ-26, DEC-68. Nothing here submits a valid registration, so no account is made.
  test("registration needs the terms box, and links to both pages", async ({
    page,
  }) => {
    await page.goto("/register");
    for (const [name, href] of [
      ["Terms & Conditions", "/terms"],
      ["Privacy Policy", "/privacy"],
    ] as const) {
      const link = page.getByRole("link", { name, exact: true });
      await expect(link).toHaveAttribute("href", href);
      // A new tab, so what was typed stays in the form.
      await expect(link).toHaveAttribute("target", "_blank");
    }

    const suffix = Math.random().toString(16).slice(2, 10);
    const fill = async (email: string) => {
      await page.getByLabel("Full name", { exact: true }).fill("Box Tester");
      await page.getByLabel("Email", { exact: true }).fill(email);
      await page
        .getByLabel("Mobile number", { exact: true })
        .fill("9000012345");
      await page
        .getByLabel("College name", { exact: true })
        .fill("Box College of Pharmacy");
      await page.getByLabel("City", { exact: true }).fill("Pune");
      await page
        .getByLabel("State", { exact: true })
        .selectOption("Maharashtra");
      await page.getByLabel("Password", { exact: true }).fill("password-1234");
      await page
        .getByLabel("Confirm password", { exact: true })
        .fill("password-1234");
    };
    const box = page.getByRole("checkbox", { name: /I accept the/ });
    const message = page.getByText(
      "Accept the Terms & Conditions and the Privacy Policy to register.",
    );
    const submit = page.getByRole("button", { name: "Create account" });

    // Everything valid, box not ticked: refused on the box alone, and nothing is created.
    await fill(`e2e-box-${suffix}@example.test`);
    await expect(box).not.toBeChecked();
    await submit.click();
    await expect(message).toBeVisible();
    await expect(box).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByText("Check your email")).toHaveCount(0);
    await expect(page.getByText("Enter a valid email address.")).toHaveCount(0);
    // The three student details were filled, so none of them is refused.
    await expect(page.getByText("Enter your college name.")).toHaveCount(0);
    await expect(page.getByText("Enter your city.")).toHaveCount(0);
    await expect(page.getByText("Choose your state.")).toHaveCount(0);

    // Box ticked, one field wrong: the field is refused and the box is not. This proves
    // the server reads the box (an action that never read it would refuse every time).
    await box.check();
    await page.getByLabel("Email", { exact: true }).fill("not-an-email");
    await page.getByLabel("Password", { exact: true }).fill("password-1234");
    await page
      .getByLabel("Confirm password", { exact: true })
      .fill("password-1234");
    await submit.click();
    await expect(page.getByText("Enter a valid email address.")).toBeVisible();
    await expect(message).toHaveCount(0);
    // A failed field does not make the student tick the box again.
    await expect(box).toBeChecked();
    // Nor type the student details again, the state included (React does not restore
    // a select by itself).
    await expect(page.getByLabel("College name", { exact: true })).toHaveValue(
      "Box College of Pharmacy",
    );
    await expect(page.getByLabel("City", { exact: true })).toHaveValue("Pune");
    await expect(page.getByLabel("State", { exact: true })).toHaveValue(
      "Maharashtra",
    );
  });
});
