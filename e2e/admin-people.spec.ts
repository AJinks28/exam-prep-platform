import { runAll } from "./helpers/cleanup";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { randomBytes } from "node:crypto";
import type { Database } from "../src/types/database";
import { adminClient, type Admin } from "./helpers/admin";
import { login } from "./helpers/app";
import { signInClient } from "./helpers/user-client";
import {
  createUser,
  deleteUser,
  setSubscription,
  type SubscriptionShape,
  type TestUser,
} from "./helpers/users";

// The admin lists of students and subscriptions and the mobile-number change (W4-05,
// AC-ADM-06, OQ-18). The students are found by a tag in their address, so the lists can be
// big (the database holds other people) and the checks stay exact.
const DAY = 86_400_000;
const tag = randomBytes(3).toString("hex");
// A number for the reassign test that no other run or person is likely to hold.
const NEW_DIGITS = `98${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;

const SHAPES: Record<string, SubscriptionShape | null> = {
  none: null,
  active: { status: "active", startsInMs: -DAY, endsInMs: 30 * DAY },
  ended: { status: "active", startsInMs: -40 * DAY, endsInMs: -3 * DAY },
  cancelled: { status: "cancelled", startsInMs: -DAY, endsInMs: 30 * DAY },
  future: { status: "active", startsInMs: 2 * DAY, endsInMs: 32 * DAY },
};

test.describe("admin students and subscriptions", () => {
  let admin: Admin;
  let adminUser: TestUser;
  let studentUser: TestUser;
  const people: Record<string, TestUser> = {};
  const bulk: TestUser[] = [];
  let adminContext: BrowserContext;
  let studentContext: BrowserContext;
  let adminPage: Page;
  let studentPage: Page;
  let studentClient: SupabaseClient<Database>;

  const mobileOf = async (id: string) =>
    (await admin.from("profiles").select("mobile").eq("id", id).single()).data
      ?.mobile ?? null;

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(240_000);
    admin = adminClient();
    adminUser = await createUser(admin, { role: "admin" });
    studentUser = await createUser(admin, { plan: "none" });
    // One student in every state of a plan; the label carries the tag.
    for (const [state, shape] of Object.entries(SHAPES)) {
      const user = await createUser(admin, {
        plan: "none",
        label: `gp${tag}-${state}`,
      });
      if (shape) await setSubscription(admin, user.id, shape);
      people[state] = user;
    }
    // Enough students for a second page of 25, found by their own tag.
    for (let i = 0; i < 27; i += 9) {
      bulk.push(
        ...(await Promise.all(
          Array.from({ length: 9 }, (_, j) =>
            createUser(admin, { plan: "none", label: `pg${tag}-${i + j}` }),
          ),
        )),
      );
    }
    adminContext = await browser.newContext();
    studentContext = await browser.newContext();
    adminPage = await adminContext.newPage();
    studentPage = await studentContext.newPage();
    await login(adminPage, adminUser);
    await adminPage.waitForURL(/\/admin$/);
    await login(studentPage, studentUser);
    await studentPage.waitForURL(/\/dashboard$/);
    studentClient = await signInClient(studentUser);
  });

  test.afterAll(async () => {
    // 34 users, a few calls each, to a database in another country: more than the default.
    test.setTimeout(240_000);
    await runAll([
      async () => void (await adminContext?.close()),
      async () => void (await studentContext?.close()),
      async () => studentUser && (await deleteUser(admin, studentUser.id)),
      async () => adminUser && (await deleteUser(admin, adminUser.id)),
      async () => {
        const everyone = [...Object.values(people), ...bulk];
        for (let i = 0; i < everyone.length; i += 9) {
          await Promise.all(
            everyone.slice(i, i + 9).map((user) => deleteUser(admin, user.id)),
          );
        }
      },
    ]);
  });

  // Walks a list's pages until the text is on one, or the list ends (the lists hold other
  // people too, so "not found" means every page was read, not that a page limit was hit).
  async function findOnPages(base: string, text: string | RegExp) {
    for (let pageNumber = 1; pageNumber <= 400; pageNumber += 1) {
      const url = `${base}${base.includes("?") ? "&" : "?"}page=${pageNumber}`;
      await adminPage.goto(url);
      // The list page has a loading screen (release 2, R2-01 B): React swaps the real
      // page in a moment after the load event, so wait for that before looking.
      await expect(
        adminPage.getByRole("status", { name: "Loading" }),
      ).toHaveCount(0);
      const hit = adminPage.getByText(text).first();
      if (await hit.isVisible().catch(() => false)) return hit;
      const next = adminPage.getByRole("link", { name: "Next", exact: true });
      if ((await next.count()) === 0) break;
    }
    return null;
  }

  test.describe("who may open them", () => {
    test("a student is sent away from both lists, and cannot call the functions either", async () => {
      for (const path of ["/admin/students", "/admin/subscriptions"]) {
        await studentPage.goto(path);
        await expect(studentPage, path).toHaveURL(/\/dashboard$/);
      }
      // Through the real API with the student's own session: refused, not empty.
      const calls = await Promise.all([
        studentClient.rpc("admin_list_students", { p_limit: 5 }),
        studentClient.rpc("admin_list_subscriptions", { p_limit: 5 }),
        studentClient.rpc("admin_set_mobile", {
          p_user_id: studentUser.id,
          p_mobile: "+919876500000",
        }),
      ]);
      for (const call of calls) expect(call.error?.code).toBe("42501");
      expect(await mobileOf(studentUser.id)).not.toBe("+919876500000");
    });

    test("a student who replays the admin's own request cannot change a mobile number", async () => {
      // The page is closed to a student, but a Server Action can be posted without the
      // page (its id is in public JavaScript), so the action checks the role itself. The
      // admin's real request is captured and sent again with the student's session.
      const victim = people.future;
      const original = (await mobileOf(victim.id))!;
      await adminPage.goto(
        `/admin/students?q=${encodeURIComponent(victim.email)}`,
      );
      await adminPage
        .getByRole("listitem")
        .filter({ hasText: victim.email })
        .getByText("Change or release the mobile number")
        .click();
      await adminPage
        .getByLabel(`Mobile number of ${victim.name}`, { exact: true })
        .fill("");
      const [captured] = await Promise.all([
        adminPage.waitForRequest(
          (request) =>
            request.method() === "POST" && "next-action" in request.headers(),
        ),
        adminPage.getByRole("button", { name: "Save", exact: true }).click(),
      ]);
      await expect(adminPage.getByText("Saved.")).toBeVisible();
      // The admin's change worked (the control); put the number back.
      expect(await mobileOf(victim.id)).toBeNull();
      await admin
        .from("profiles")
        .update({ mobile: original })
        .eq("id", victim.id);

      const replay = await studentContext.request.post(captured.url(), {
        headers: captured.headers(),
        data: captured.postDataBuffer() ?? undefined,
        maxRedirects: 0,
      });
      // Whatever the answer, nothing changed.
      expect(replay.status()).toBeLessThan(500);
      expect(await mobileOf(victim.id)).toBe(original);

      // The control that makes that mean something: the same captured request sent with the
      // admin's session does change it, so the request is still valid and only the role
      // stopped the student. Then the number is put back.
      const asAdmin = await adminContext.request.post(captured.url(), {
        headers: captured.headers(),
        data: captured.postDataBuffer() ?? undefined,
        maxRedirects: 0,
      });
      expect(asAdmin.status()).toBeLessThan(500);
      expect(await mobileOf(victim.id)).toBeNull();
      await admin
        .from("profiles")
        .update({ mobile: original })
        .eq("id", victim.id);
    });

    test("a visitor who is not logged in is sent to log in", async ({
      browser,
    }) => {
      const context = await browser.newContext();
      try {
        const page = await context.newPage();
        await page.goto("/admin/students");
        await expect(page).toHaveURL(/\/login\?next=%2Fadmin%2Fstudents/);
      } finally {
        await context.close();
      }
    });

    test("the admin menu leads to both lists", async () => {
      await adminPage.goto("/admin");
      // The menu itself: the overview lists the same links again under "Tools".
      const menu = adminPage.getByRole("navigation", { name: "Admin" });
      await menu.getByRole("link", { name: "Students", exact: true }).click();
      await expect(adminPage).toHaveURL(/\/admin\/students$/);
      await menu
        .getByRole("link", { name: "Subscriptions", exact: true })
        .click();
      await expect(adminPage).toHaveURL(/\/admin\/subscriptions$/);
    });
  });

  test.describe("students (AC-ADM-06)", () => {
    test("each student shows their email, mobile number and the right plan state", async () => {
      await adminPage.goto(`/admin/students?q=gp${tag}`);
      await expect(adminPage.getByRole("status")).toContainText(
        "5 students match",
      );
      const expected: Record<string, RegExp> = {
        none: /No plan/,
        active: /Active until/,
        ended: /Not active \(last ended/,
        // Nothing has ended for these two: their end date is ahead.
        cancelled: /Not active \(end date/,
        future: /Not active \(end date/,
      };
      for (const [state, user] of Object.entries(people)) {
        const row = adminPage
          .getByRole("listitem")
          .filter({ hasText: user.email });
        await expect(row, state).toHaveCount(1);
        await expect(row, state).toContainText(expected[state]);
        await expect(row, state).toContainText(`+91`);
        await expect(row, state).toContainText(/Joined \d{1,2} \w{3,4} \d{4}/);
      }
      // The admin is not a student, and never listed.
      await expect(adminPage.getByText(adminUser.email)).toHaveCount(0);
    });

    test("search finds by name, email and mobile number however typed, and says when nothing matches", async () => {
      const target = people.active;
      const mobile = (await mobileOf(target.id))!;
      const digits = mobile.slice(3);
      const spaced = `${digits.slice(0, 5)} ${digits.slice(5)}`;
      for (const q of [
        target.email.toLowerCase(),
        target.name.toUpperCase(),
        digits,
        spaced,
        mobile,
      ]) {
        await adminPage.goto(`/admin/students?q=${encodeURIComponent(q)}`);
        await expect(
          adminPage.getByRole("listitem").filter({ hasText: target.email }),
          q,
        ).toHaveCount(1);
      }
      await adminPage.goto(
        `/admin/students?q=${encodeURIComponent(`nobody-${tag}-xyz`)}`,
      );
      await expect(
        adminPage.getByText("No student matches this search."),
      ).toBeVisible();
      // A wildcard is a plain character: it does not list everyone.
      await adminPage.goto("/admin/students?q=%25");
      await expect(
        adminPage.getByText("No student matches this search."),
      ).toBeVisible();
    });

    test("pages of 25: the second page, the search kept, and a page past the end", async () => {
      await adminPage.goto(`/admin/students?q=pg${tag}`);
      await expect(adminPage.getByRole("status")).toContainText(
        "27 students match",
      );
      await expect(adminPage.locator("main").getByRole("listitem")).toHaveCount(
        25,
      );
      await expect(
        adminPage.getByText("Page 1 of 2 (25 per page)"),
      ).toBeVisible();
      await adminPage.getByRole("link", { name: "Next", exact: true }).click();
      await expect(adminPage).toHaveURL(new RegExp(`q=pg${tag}&page=2$`));
      await expect(adminPage.locator("main").getByRole("listitem")).toHaveCount(
        2,
      );
      await expect(adminPage.getByText("Page 2 of 2")).toBeVisible();
      await adminPage
        .getByRole("link", { name: "Previous", exact: true })
        .click();
      await expect(adminPage.locator("main").getByRole("listitem")).toHaveCount(
        25,
      );

      await adminPage.goto(`/admin/students?q=pg${tag}&page=99`);
      await expect(
        adminPage.getByText("There are no students on this page."),
      ).toBeVisible();
      await adminPage
        .getByRole("link", { name: "Go to the first page" })
        .click();
      await expect(adminPage.locator("main").getByRole("listitem")).toHaveCount(
        25,
      );
    });

    test("an address that is not a page number still shows the list", async () => {
      for (const query of ["page=abc", "page=-3", "page=1e3&q=", "q=%20%20"]) {
        await adminPage.goto(`/admin/students?${query}`);
        await expect(
          adminPage.getByRole("heading", { name: "Students" }),
        ).toBeVisible();
        await expect(adminPage.getByRole("status")).toBeVisible();
      }
    });

    test("the list fits a phone", async () => {
      await adminPage.setViewportSize({ width: 360, height: 800 });
      try {
        for (const path of [
          `/admin/students?q=gp${tag}`,
          "/admin/subscriptions",
        ]) {
          await adminPage.goto(path);
          await adminPage.getByRole("heading", { level: 1 }).waitFor();
          const overflow = await adminPage.evaluate(
            () => document.documentElement.scrollWidth - window.innerWidth,
          );
          expect(overflow, path).toBeLessThanOrEqual(0);
        }
      } finally {
        await adminPage.setViewportSize({ width: 1280, height: 720 });
      }
    });
  });

  test.describe("subscriptions (AC-ADM-06)", () => {
    test("Active lists the active plan with its student, plan and payment, and none of the others", async () => {
      const hit = await findOnPages(
        "/admin/subscriptions?filter=active",
        people.active.email,
      );
      expect(hit, "the active student is in the active list").not.toBeNull();
      const row = adminPage
        .getByRole("listitem")
        .filter({ hasText: people.active.email });
      await expect(row).toHaveCount(1);
      await expect(row).toContainText("Active");
      await expect(row).not.toContainText("Not active");
      // The fixture plans have an order but no payment id yet, which the page says as it is.
      await expect(row).toContainText(/Order e2e_/);
      await expect(row).toContainText(
        /\d{1,2} \w{3,4} \d{4} to \d{1,2} \w{3,4} \d{4}/,
      );
      // None of the four others is active, wherever they are in the list.
      for (const state of ["ended", "cancelled", "future", "none"]) {
        const found = await findOnPages(
          "/admin/subscriptions?filter=active",
          people[state].email,
        );
        expect(found, `${state} is not in the active list`).toBeNull();
      }
    });

    test("Not active lists ended, cancelled and not-started plans with the reason, and not the active one", async () => {
      for (const [state, reason] of [
        ["ended", /Not active, ended/],
        ["cancelled", /Not active, cancelled/],
        ["future", /Not active, not started yet/],
      ] as const) {
        const hit = await findOnPages(
          "/admin/subscriptions?filter=ended",
          people[state].email,
        );
        expect(hit, `${state} is in the not-active list`).not.toBeNull();
        await expect(
          adminPage
            .getByRole("listitem")
            .filter({ hasText: people[state].email }),
        ).toContainText(reason);
      }
      expect(
        await findOnPages(
          "/admin/subscriptions?filter=ended",
          people.active.email,
        ),
        "the active student is not in the not-active list",
      ).toBeNull();
    });

    test("All lists the active and the not-active plans, and a filter that is not known shows all", async () => {
      for (const state of ["active", "ended", "cancelled", "future"]) {
        expect(
          await findOnPages("/admin/subscriptions", people[state].email),
          state,
        ).not.toBeNull();
      }
      await adminPage.goto("/admin/subscriptions?filter=expired");
      await expect(
        adminPage.getByRole("heading", { name: "Subscriptions" }),
      ).toBeVisible();
      await expect(
        adminPage.getByRole("link", { name: "All", exact: true }),
      ).toHaveAttribute("aria-current", "page");
    });
  });

  test.describe("changing a mobile number (OQ-18)", () => {
    async function openRow(user: TestUser) {
      await adminPage.goto(
        `/admin/students?q=${encodeURIComponent(user.email)}`,
      );
      const row = adminPage
        .getByRole("listitem")
        .filter({ hasText: user.email });
      await expect(row).toHaveCount(1);
      await row.getByText("Change or release the mobile number").click();
      return row;
    }
    const input = (user: TestUser) =>
      adminPage.getByLabel(`Mobile number of ${user.name}`, { exact: true });

    test("a new number is saved, a typed-with-spaces number is normalised, and the list shows it", async () => {
      const user = people.none;
      await openRow(user);
      await input(user).fill(
        `${NEW_DIGITS.slice(0, 5)} ${NEW_DIGITS.slice(5)}`,
      );
      await adminPage
        .getByRole("button", { name: "Save", exact: true })
        .click();
      await expect(adminPage.getByText("Saved.")).toBeVisible();
      expect(await mobileOf(user.id)).toBe(`+91${NEW_DIGITS}`);
      await adminPage.goto(
        `/admin/students?q=${encodeURIComponent(user.email)}`,
      );
      await expect(
        adminPage.getByRole("listitem").filter({ hasText: user.email }),
      ).toContainText(`+91${NEW_DIGITS}`);
      // Nobody else was touched.
      expect(await mobileOf(people.active.id)).not.toBe(`+91${NEW_DIGITS}`);
    });

    test("an empty entry releases the number, which another student can then take", async () => {
      const [from, to] = [people.none, people.ended];
      const taken = (await mobileOf(from.id))!;
      await openRow(from);
      await input(from).fill("");
      await adminPage
        .getByRole("button", { name: "Save", exact: true })
        .click();
      await expect(adminPage.getByText("Saved.")).toBeVisible();
      expect(await mobileOf(from.id)).toBeNull();
      await adminPage.goto(
        `/admin/students?q=${encodeURIComponent(from.email)}`,
      );
      await expect(
        adminPage.getByRole("listitem").filter({ hasText: from.email }),
      ).toContainText("No mobile number");

      await openRow(to);
      await input(to).fill(taken);
      await adminPage
        .getByRole("button", { name: "Save", exact: true })
        .click();
      await expect(adminPage.getByText("Saved.")).toBeVisible();
      expect(await mobileOf(to.id)).toBe(taken);
    });

    test("a number another account holds, and one that is not valid, are refused and change nothing", async () => {
      const [target, holder] = [people.cancelled, people.active];
      const before = await mobileOf(target.id);
      const held = (await mobileOf(holder.id))!;
      await openRow(target);
      await input(target).fill(held);
      await adminPage
        .getByRole("button", { name: "Save", exact: true })
        .click();
      await expect(
        adminPage.getByText("Another account already has this number."),
      ).toBeVisible();
      await input(target).fill("12345");
      await adminPage
        .getByRole("button", { name: "Save", exact: true })
        .click();
      await expect(
        adminPage.getByText(/Enter a valid 10-digit Indian mobile number/),
      ).toBeVisible();
      expect(await mobileOf(target.id)).toBe(before);
      expect(await mobileOf(holder.id)).toBe(held);
    });
  });
});
