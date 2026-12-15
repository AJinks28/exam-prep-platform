import { randomBytes } from "node:crypto";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import {
  adminClient,
  EMAIL_DOMAIN,
  EMAIL_PREFIX,
  type Admin,
} from "./helpers/admin";
import { openSession } from "./helpers/app";
import { runAll } from "./helpers/cleanup";
import {
  createUser,
  deleteUser,
  setPlan,
  type TestUser,
} from "./helpers/users";

// Referrals (item 8 of the client's revision list, DEC-83): every student has a code,
// a friend who registers with it is recorded as referred, the referral counts once the
// friend has bought a plan, and the admin marks the cashback (paid by hand, outside the
// platform) as paid.
//
// One referrer, a friend who has a plan and a friend who has none. The friends are made
// through the admin API with the code in their sign-up data, in small letters, so the
// database's own sign-up trigger does the recording (no verification email is sent).
// The tests run in order and share fixtures: run the whole file.
test.describe("referrals", () => {
  let admin: Admin;
  let referrer: TestUser;
  let adminUser: TestUser;
  let code: string;
  const friends: { id: string; name: string }[] = [];
  let context: BrowserContext;
  let page: Page;
  let adminContext: BrowserContext;
  let adminPage: Page;
  const tag = randomBytes(4).toString("hex");

  async function addFriend(label: string, typedCode: string) {
    const name = `E2E ${tag} ${label}`;
    const { data, error } = await admin.auth.admin.createUser({
      email: `${EMAIL_PREFIX}${label}-${tag}${EMAIL_DOMAIN}`,
      password: randomBytes(12).toString("base64url"),
      email_confirm: true,
      user_metadata: {
        full_name: name,
        mobile: `+9190000${String(10_000 + Math.floor(Math.random() * 90_000))}`,
        referral_code: typedCode,
      },
    });
    if (error) throw new Error(`creating a friend: ${error.code ?? "failed"}`);
    friends.push({ id: data.user.id, name });
    return { id: data.user.id, name };
  }

  const card = (on: Page) =>
    on.getByRole("listitem").filter({ hasText: `Code ${code}` });
  const friendRow = (on: Page, name: string) =>
    card(on).getByRole("listitem").filter({ hasText: name });

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(180_000);
    admin = adminClient();
    referrer = await createUser(admin, { label: "referrer" });
    adminUser = await createUser(admin, { role: "admin" });
    const own = await admin
      .from("profiles")
      .select("referral_code")
      .eq("id", referrer.id)
      .single();
    if (own.error) throw new Error("reading the referrer's code");
    code = own.data.referral_code;
    ({ context, page } = await openSession(browser, referrer));
    ({ context: adminContext, page: adminPage } = await openSession(
      browser,
      adminUser,
    ));
  });

  test.afterAll(async () => {
    test.setTimeout(180_000);
    await runAll([
      async () => {
        await context?.close();
      },
      async () => {
        await adminContext?.close();
      },
      ...friends.map((friend) => async () => {
        await deleteUser(admin, friend.id);
      }),
      async () => {
        if (referrer) await deleteUser(admin, referrer.id);
      },
      async () => {
        if (adminUser) await deleteUser(admin, adminUser.id);
      },
    ]);
  });

  test("the register form refuses a code that is nobody's, and keeps what was typed", async ({
    browser,
  }) => {
    const visitor = await browser.newContext();
    const form = await visitor.newPage();
    try {
      await form.goto("/register");
      await form.getByLabel("Full name").fill(`E2E ${tag} visitor`);
      await form.getByLabel("Email").fill(`e2e-visitor-${tag}@example.test`);
      await form.getByLabel("Mobile number").fill("9000012345");
      await form.getByLabel("College name").fill("E2E College");
      await form.getByLabel("City").fill("Pune");
      await form.getByLabel("State").selectOption({ index: 1 });
      await form
        .getByLabel("Password", { exact: true })
        .fill("E2e-visitor-9x!");
      await form.getByLabel("Confirm password").fill("E2e-visitor-9x!");
      await form.getByLabel("Referral code").fill("NOBODY99");
      await form.getByRole("checkbox").check();
      await form.getByRole("button", { name: "Create account" }).click();
      await expect(form.locator("form")).toContainText(
        "This referral code is not valid. Check it with your friend, or leave it empty.",
      );
      await expect(form).toHaveURL(/\/register$/);
      await expect(form.getByLabel("Referral code")).toHaveValue("NOBODY99");
      // No account was made.
      const { data } = await admin
        .from("profiles")
        .select("id")
        .eq("referral_code_used", "NOBODY99")
        .like("full_name", `E2E ${tag}%`);
      expect(data ?? []).toHaveLength(0);
    } finally {
      await visitor.close();
    }
  });

  test("a student sees their own code, and how many friends joined and bought a plan", async () => {
    // The code is on the Pricing & Referral page, and not on the dashboard (DEC-86).
    await page.goto("/dashboard");
    await expect(page.locator("main")).not.toContainText(code);
    await page.goto("/subscribe");
    const section = page.locator('section[aria-labelledby="referral"]');
    await expect(
      section.getByRole("heading", { name: "Refer a friend, get cashback" }),
    ).toBeVisible();
    // The client's offer, and no limit on it.
    await expect(section).toContainText("₹99");
    await expect(section).toContainText("₹49");
    await expect(section).not.toContainText("up to 10");
    await expect(
      section.getByRole("button", { name: "Copy code" }),
    ).toBeVisible();
    await expect(section).toContainText(code);
    await expect(section).toContainText(
      "Nobody has joined with your code yet.",
    );

    // Two friends type the code, one of them in small letters with spaces around it.
    const paying = await addFriend("paying", `  ${code.toLowerCase()} `);
    await addFriend("waiting", code);
    const stored = await admin
      .from("profiles")
      .select("id, referred_by")
      .in(
        "id",
        friends.map((friend) => friend.id),
      );
    if (stored.error) throw new Error("reading the friends");
    expect(stored.data.map((row) => row.referred_by)).toEqual([
      referrer.id,
      referrer.id,
    ]);

    await page.reload();
    await expect(section).toContainText(
      "2 friends have joined with your code, and 0 of them have bought a plan.",
    );
    await setPlan(admin, paying.id, "active");
    await page.reload();
    await expect(section).toContainText(
      "2 friends have joined with your code, and 1 of them has bought a plan.",
    );
    // A student's page never names the friends.
    await expect(page.locator("main")).not.toContainText(`E2E ${tag} paying`);
  });

  test("the admin sees who joined with whose code, which referral counts, and marks the cashback paid", async () => {
    await adminPage.goto("/admin");
    await adminPage
      .getByRole("navigation")
      .getByRole("link", { name: "Referrals" })
      .first()
      .click();
    await expect(adminPage).toHaveURL(/\/admin\/referrals$/);
    await expect(
      adminPage.getByRole("heading", { name: "Referrals", level: 1 }),
    ).toBeVisible();

    await expect(card(adminPage)).toHaveCount(1);
    await expect(card(adminPage)).toContainText(referrer.name);
    await expect(card(adminPage)).toContainText(referrer.email);
    await expect(card(adminPage)).toContainText(
      "2 joined, 1 counts, 0 cashbacks paid, 1 to pay",
    );

    const paying = friendRow(adminPage, `E2E ${tag} paying`);
    const waiting = friendRow(adminPage, `E2E ${tag} waiting`);
    // Every friend who has bought a plan counts: there is no limit (DEC-86).
    await expect(paying).toContainText("Has bought a plan: counts");
    await expect(adminPage.locator("main")).not.toContainText("of 10");
    await expect(paying).toContainText("First paid");
    await expect(waiting).toContainText("Has not bought a plan yet");
    // Only a referral that counts can be marked.
    await expect(waiting.getByRole("button")).toHaveCount(0);

    await paying.getByRole("button", { name: /Mark cashback paid/ }).click();
    await expect(paying).toContainText("Cashback paid on");
    await expect(card(adminPage)).toContainText(
      "2 joined, 1 counts, 1 cashback paid",
    );
    await expect(card(adminPage)).not.toContainText("to pay");
    const marked = await admin
      .from("profiles")
      .select("referral_cashback_paid_at, referral_cashback_paid_by")
      .eq("id", friends[0].id)
      .single();
    expect(marked.data?.referral_cashback_paid_at).not.toBeNull();
    expect(marked.data?.referral_cashback_paid_by).toBe(adminUser.id);

    // The mark can be taken back, after a question.
    adminPage.once("dialog", (dialog) => dialog.accept());
    await paying.getByRole("button", { name: /Undo cashback paid/ }).click();
    await expect(
      paying.getByRole("button", { name: /Mark cashback paid/ }),
    ).toBeVisible();
    await expect(paying).not.toContainText("Cashback paid on");
  });

  test("a student cannot open the admin's referral page", async () => {
    await page.goto("/admin/referrals");
    await expect(page).not.toHaveURL(/\/admin/);
  });
});
