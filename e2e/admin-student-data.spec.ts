import { runAll } from "./helpers/cleanup";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { randomBytes } from "node:crypto";
import { CSV_HEADER } from "../src/lib/admin/students-csv";
import { adminClient, type Admin } from "./helpers/admin";
import { login } from "./helpers/app";
import {
  createUser,
  deleteUser,
  setSubscription,
  type TestUser,
} from "./helpers/users";

// The student details an admin sees, the filters and the download (DEC-75, item 7). Four
// students found by a tag in their address, so the checks stay exact in a database that
// holds other people. One admin and one student log in (the sign-in limit is per address).
const DAY = 86_400_000;
const tag = randomBytes(3).toString("hex");
const HOSTILE_COLLEGE = '=HYPERLINK("http://evil","x")';

test.describe("student data for the admin", () => {
  let admin: Admin;
  let adminUser: TestUser;
  let studentUser: TestUser;
  const people: Record<"a" | "b" | "c" | "d", TestUser> = {} as never;
  let adminContext: BrowserContext;
  let studentContext: BrowserContext;
  let adminPage: Page;
  let studentPage: Page;

  const details = {
    a: {
      college_name: `Govt College of Pharmacy ${tag}`,
      city: "Pune",
      state: "Maharashtra",
      referral_code_used: `REF${tag}`,
    },
    b: {
      college_name: `City Institute ${tag}`,
      city: "Mumbai",
      state: "Maharashtra",
    },
    c: {
      college_name: HOSTILE_COLLEGE,
      city: "Kochi, Central",
      state: "Kerala",
    },
    d: {},
  } as const;

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(240_000);
    admin = adminClient();
    adminUser = await createUser(admin, { role: "admin" });
    studentUser = await createUser(admin, { plan: "none" });
    for (const key of ["a", "b", "c", "d"] as const) {
      people[key] = await createUser(admin, {
        plan: "none",
        label: `sd${tag}-${key}`,
      });
      // Student d has no details at all: nothing to write.
      if (Object.keys(details[key]).length === 0) continue;
      const { error } = await admin
        .from("profiles")
        .update(details[key])
        .eq("id", people[key].id);
      if (error) throw new Error(`setting details: ${error.code}`);
    }
    await setSubscription(admin, people.a.id, {
      status: "active",
      startsInMs: -DAY,
      endsInMs: 30 * DAY,
    });
    await setSubscription(admin, people.c.id, {
      status: "active",
      startsInMs: -40 * DAY,
      endsInMs: -3 * DAY,
    });
    adminContext = await browser.newContext();
    studentContext = await browser.newContext();
    adminPage = await adminContext.newPage();
    studentPage = await studentContext.newPage();
    await login(adminPage, adminUser);
    await adminPage.waitForURL(/\/admin$/);
    await login(studentPage, studentUser);
    await studentPage.waitForURL(/\/dashboard$/);
  });

  test.afterAll(async () => {
    test.setTimeout(240_000);
    await runAll([
      async () => void (await adminContext?.close()),
      async () => void (await studentContext?.close()),
      // The log rows of this admin's downloads: the user's deletion would only blank them.
      async () => {
        if (!adminUser) return;
        const { error } = await admin
          .from("student_exports")
          .delete()
          .eq("admin_id", adminUser.id);
        if (error) throw new Error(`removing export rows: ${error.code}`);
      },
      async () => studentUser && (await deleteUser(admin, studentUser.id)),
      async () => adminUser && (await deleteUser(admin, adminUser.id)),
      async () => {
        for (const user of Object.values(people)) {
          if (user) await deleteUser(admin, user.id);
        }
      },
    ]);
  });

  const row = (page: Page, user: TestUser) =>
    page.getByRole("listitem").filter({ hasText: user.email });
  const list = (query: string) => `/admin/students?q=sd${tag}${query}`;

  test("each student shows the college, city, state, plan and referral code", async () => {
    await adminPage.goto(list(""));
    await expect(adminPage.getByRole("status")).toContainText("4 students");
    const a = row(adminPage, people.a);
    await expect(a).toContainText(
      `Govt College of Pharmacy ${tag}, Pune, Maharashtra`,
    );
    await expect(a).toContainText(`Referral code: REF${tag}`);
    await expect(a).toContainText("Plan: ");
    await expect(a).not.toContainText("Plan: none");
    await expect(row(adminPage, people.b)).toContainText("Plan: none");
    await expect(row(adminPage, people.b)).not.toContainText("Referral code");
    await expect(row(adminPage, people.d)).toContainText("No college details");
  });

  test("the filters narrow the list: state, part of a college, state of the plan, and together", async () => {
    await adminPage.goto(list("&state=Maharashtra"));
    await expect(adminPage.getByRole("status")).toContainText(
      "2 students match",
    );
    await expect(row(adminPage, people.a)).toBeVisible();
    await expect(row(adminPage, people.b)).toBeVisible();
    await expect(row(adminPage, people.c)).toHaveCount(0);

    await adminPage.goto(list("&state=Kerala"));
    await expect(adminPage.getByRole("status")).toContainText(
      "1 student match",
    );
    await expect(row(adminPage, people.c)).toBeVisible();

    // A part of a name, in any case.
    await adminPage.goto(
      list(`&college=${encodeURIComponent("GOVT college")}`),
    );
    await expect(adminPage.getByRole("status")).toContainText(
      "1 student match",
    );
    await expect(row(adminPage, people.a)).toBeVisible();

    await adminPage.goto(list("&plan=ended"));
    await expect(row(adminPage, people.c)).toBeVisible();
    await expect(row(adminPage, people.a)).toHaveCount(0);
    await adminPage.goto(list("&plan=none"));
    await expect(adminPage.getByRole("status")).toContainText(
      "2 students match",
    );

    await adminPage.goto(list("&state=Maharashtra&plan=none"));
    await expect(adminPage.getByRole("status")).toContainText(
      "1 student match",
    );
    await expect(row(adminPage, people.b)).toBeVisible();

    // A state that is not on the list is dropped, like any bad address-bar value.
    await adminPage.goto(list("&state=Atlantis"));
    await expect(adminPage.getByRole("status")).toContainText("4 students");
  });

  test("the form's filters work, keep their values and clear", async () => {
    await adminPage.goto(list(""));
    await adminPage.getByLabel("State", { exact: true }).selectOption("Kerala");
    await adminPage.getByRole("button", { name: "Search" }).click();
    await expect(adminPage).toHaveURL(/state=Kerala/);
    await expect(adminPage.getByLabel("State", { exact: true })).toHaveValue(
      "Kerala",
    );
    await expect(row(adminPage, people.c)).toBeVisible();
    await adminPage.getByRole("link", { name: "Clear" }).click();
    await expect(adminPage).toHaveURL(/\/admin\/students$/);
    await expect(adminPage.getByLabel("State", { exact: true })).toHaveValue(
      "",
    );
  });

  let logRowsBefore = 0;

  test("the download is the same set as the list, as a CSV that Excel can open", async () => {
    const { count } = await admin
      .from("student_exports")
      .select("id", { count: "exact", head: true })
      .eq("admin_id", adminUser.id);
    logRowsBefore = count ?? 0;

    await adminPage.goto(list(""));
    const link = adminPage.getByRole("link", {
      name: "Download these students (CSV)",
    });
    await expect(link).toHaveAttribute(
      "href",
      `/admin/students/export?q=sd${tag}`,
    );
    const answer = await adminPage.request.get(
      `/admin/students/export?q=sd${tag}`,
    );
    expect(answer.status()).toBe(200);
    expect(answer.headers()["content-type"]).toContain("text/csv");
    expect(answer.headers()["content-disposition"]).toMatch(
      /^attachment; filename="students-\d{4}-\d{2}-\d{2}\.csv"$/,
    );
    expect(answer.headers()["cache-control"]).toContain("no-store");

    const text = await answer.text();
    expect(text.charCodeAt(0)).toBe(0xfeff);
    const lines = text.slice(1).split("\r\n");
    expect(lines[0]).toBe(CSV_HEADER.join(","));
    // The header, the four students and the empty piece after the last line break.
    expect(lines.filter(Boolean)).toHaveLength(5);

    const a = lines.find((line) => line.includes(people.a.email)) ?? "";
    expect(a).toContain(`Govt College of Pharmacy ${tag},Pune,Maharashtra`);
    expect(a).toContain(`,REF${tag}`);
    expect(a).toContain(",Active,");
    // A formula typed as a college name is text in the file, and a comma stays in its cell.
    const c = lines.find((line) => line.includes(people.c.email)) ?? "";
    expect(c).toContain(`"'=HYPERLINK(""http://evil"",""x"")"`);
    expect(c).toContain('"Kochi, Central"');
    expect(c).toContain(",Not active,");
    // No cell of the file starts with a character a spreadsheet runs: the mobile starts
    // with a plus and is neutralised too.
    expect(a).toMatch(/,'\+91\d{10},/);
  });

  test("the download takes the filters of the list, and never a page", async () => {
    const answer = await adminPage.request.get(
      `/admin/students/export?q=sd${tag}&state=Maharashtra&page=2`,
    );
    const lines = (await answer.text()).slice(1).split("\r\n").filter(Boolean);
    expect(lines).toHaveLength(3);
    expect(lines.join("\n")).not.toContain(people.c.email);
    expect(lines.join("\n")).toContain(people.a.email);
    expect(lines.join("\n")).toContain(people.b.email);
  });

  test("each download is recorded with its admin, its size and its filters, and never the search text", async () => {
    const { data, error } = await admin
      .from("student_exports")
      .select("row_count, filters, created_at")
      .eq("admin_id", adminUser.id)
      .order("created_at", { ascending: true });
    expect(error).toBeNull();
    // Two downloads so far in this spec: the whole set of four, then the Maharashtra two
    // (the next test adds two more, and a refused one adds none).
    expect(data).toHaveLength(logRowsBefore + 2);
    const [first, second] = (data ?? []).slice(logRowsBefore);
    expect(first).toMatchObject({
      row_count: 4,
      filters: { search_used: true },
    });
    expect(second).toMatchObject({
      row_count: 2,
      filters: { search_used: true, state: "Maharashtra" },
    });
    expect(JSON.stringify(data)).not.toContain(tag);
  });

  test("a download started from another site is refused and leaves no record", async () => {
    const before = await admin
      .from("student_exports")
      .select("id", { count: "exact", head: true })
      .eq("admin_id", adminUser.id);
    for (const site of ["cross-site", "same-site"]) {
      const refused = await adminPage.request.get(
        `/admin/students/export?q=sd${tag}`,
        { headers: { "sec-fetch-site": site } },
      );
      expect(refused.status(), site).toBe(403);
      expect(refused.headers()["content-type"] ?? "").not.toContain("text/csv");
    }
    // The same request from this site, or typed into the address bar, is served.
    for (const site of ["same-origin", "none"]) {
      const served = await adminPage.request.get(
        `/admin/students/export?q=sd${tag}`,
        { headers: { "sec-fetch-site": site } },
      );
      expect(served.status(), site).toBe(200);
    }
    const after = await admin
      .from("student_exports")
      .select("id", { count: "exact", head: true })
      .eq("admin_id", adminUser.id);
    // Only the two that were served were recorded.
    expect(after.count).toBe((before.count ?? 0) + 2);
  });

  test("a student and a visitor get no file and leave no record", async ({
    browser,
  }) => {
    const before = await admin
      .from("student_exports")
      .select("id", { count: "exact", head: true });
    const asStudent = await studentPage.request.get("/admin/students/export", {
      maxRedirects: 0,
    });
    expect([301, 302, 303, 307, 308]).toContain(asStudent.status());
    expect(asStudent.headers()["content-type"] ?? "").not.toContain("text/csv");

    const visitor = await browser.newContext();
    try {
      const asVisitor = await visitor.request.get("/admin/students/export", {
        maxRedirects: 0,
      });
      expect([301, 302, 303, 307, 308]).toContain(asVisitor.status());
      expect(asVisitor.headers()["content-type"] ?? "").not.toContain(
        "text/csv",
      );
    } finally {
      await visitor.close();
    }
    const after = await admin
      .from("student_exports")
      .select("id", { count: "exact", head: true });
    expect(after.count).toBe(before.count);
  });
});
