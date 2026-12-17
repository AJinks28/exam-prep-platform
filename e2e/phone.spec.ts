import { readdirSync } from "node:fs";
import { join } from "node:path";
import { runAll } from "./helpers/cleanup";
import { expect, test, type Page } from "@playwright/test";
import { adminClient, type Admin } from "./helpers/admin";
import { openSession } from "./helpers/app";
import {
  createUser,
  deleteUser,
  recoveryLink,
  type TestUser,
} from "./helpers/users";
import {
  createTest,
  createWorld,
  deleteWorld,
  type World,
} from "./helpers/world";

// A phone-sized pass of every page (W5-02; the handoff listed it as not covered): at 320,
// 360 and 390 px wide nothing makes a page scroll sideways, with real data behind each
// page (a long question, a test, a result, a report, students). The pages that a spec of
// their own already checked at 360 px (the plans page, the admin lists, the overview, the
// bulk upload, the static pages) are in this list too, so one file answers "every page".
// A last test lists the pages of the app and fails for one that is not in this file, so a
// new page cannot skip the check. Not covered: how the pages look (spacing, readability)
// and Safari; the size of tap targets is checked by the specs of the screens that had
// the problem (practice, the admin header).
// The tests run in order and share fixtures: run the whole file, not one test of it.
const WIDTHS = [320, 360, 390] as const;
const LONG_STEM_WORD = "Averyveryverylongwordwithnobreaksatall";
const LONG_OPTION_WORD = "Unbrokenoptiontextwithoutanyspaces";

// Page patterns, as the folder names under src/app (route groups removed).
const COVERED: string[] = [];

async function sideways(page: Page) {
  return page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
}

test.describe("every page fits a phone", () => {
  let admin: Admin;
  let world: World;
  let student: TestUser;
  let adminUser: TestUser;
  let resetUser: TestUser;
  let page: Page;
  let adminPage: Page;
  let visitor: Page;
  const closers: (() => Promise<void>)[] = [];
  let testRow: { id: string; title: string };
  let practiceUrl = "";
  let attemptUrl = "";
  let resultsUrl = "";
  let postId = "";
  let postSlug = "";

  async function check(on: Page, pattern: string, path: string) {
    for (const width of WIDTHS) {
      await on.setViewportSize({ width, height: 800 });
      const response = await on.goto(path);
      expect(response?.status(), `${path} at ${width}px`).toBeLessThan(400);
      await on.getByRole("heading", { level: 1 }).first().waitFor();
      expect(await sideways(on), `${path} at ${width}px`).toBeLessThanOrEqual(
        0,
      );
    }
    // Marked as covered only once every width has passed.
    COVERED.push(pattern);
  }

  test.beforeAll(async ({ browser }) => {
    admin = adminClient();
    world = await createWorld(admin, 6);
    testRow = await createTest(admin, world, { questionCount: 3, minutes: 10 });
    // A published blog post whose title, summary, text and table are long unbroken words
    // (DEC-78): a title of one long word once pushed the homepage 745 px wide.
    postSlug = `e2e-${world.tag}-phone`;
    const post = await admin
      .from("blog_posts")
      .insert({
        title: `E2E ${world.tag} ${LONG_STEM_WORD.repeat(3)}`,
        slug: postSlug,
        summary: `Summary ${LONG_OPTION_WORD.repeat(3)}`,
        body: [
          `## Heading ${LONG_STEM_WORD.repeat(3)}`,
          "",
          LONG_OPTION_WORD.repeat(8),
          "",
          "| a | b | c |",
          "| --- | --- | --- |",
          `| ${LONG_OPTION_WORD.repeat(2)} | ${LONG_STEM_WORD.repeat(2)} | x |`,
        ].join("\n"),
        is_published: true,
        published_at: "2099-01-01T00:00:00Z",
      })
      .select("id")
      .single();
    if (post.error) throw new Error(`creating a post: ${post.error.code}`);
    postId = post.data.id;
    // A long, unbroken word in every stem and in option A: the usual way a page is pushed
    // wide. Every question has it, so whichever ones a session draws, it is shown.
    for (const question of world.questions) {
      const longText = await admin
        .from("questions")
        .update({
          stem: `${question.stem} ${LONG_STEM_WORD.repeat(6)} ${"and a long sentence that keeps going ".repeat(6)}`,
          options: ["A", "B", "C", "D"].map((key) => ({
            key,
            text:
              key === "A"
                ? `Option A of question ${question.n} ${LONG_OPTION_WORD.repeat(6)}`
                : `Option ${key} of question ${question.n}`,
          })),
        })
        .eq("id", question.id);
      expect(longText.error, "making the stem long").toBeNull();
    }
    // Also a long explanation (shown after an answer, in the review and on the summary).
    for (const question of world.questions) {
      const longExplanation = await admin
        .from("question_solutions")
        .update({
          explanation: `${world.marker} #${question.n} ${"Anexplanationwordthatnevergetsabreakanywhere".repeat(6)}`,
        })
        .eq("question_id", question.id);
      expect(longExplanation.error, "making the explanation long").toBeNull();
    }
    student = await createUser(admin);
    adminUser = await createUser(admin, { role: "admin" });
    resetUser = await createUser(admin, { plan: "none", label: "reset" });
    // A bookmark, so the bookmarks page has a long question on it.
    const bookmark = await admin
      .from("bookmarks")
      .insert({ user_id: student.id, question_id: world.questions[0].id });
    expect(bookmark.error, "bookmarking").toBeNull();
    // A report for the admin's list.
    const report = await admin.from("question_reports").insert({
      question_id: world.questions[1].id,
      user_id: student.id,
      reason: "A long reason ".repeat(40),
    });
    expect(report.error, "reporting").toBeNull();

    const s = await openSession(browser, student);
    const a = await openSession(browser, adminUser);
    page = s.page;
    adminPage = a.page;
    const v = await browser.newContext();
    visitor = await v.newPage();
    closers.push(
      async () => void (await s.context.close()),
      async () => void (await a.context.close()),
      async () => void (await v.close()),
    );
  });

  test.afterAll(async () => {
    await runAll([
      ...closers.map((close) => async () => close()),
      // The users first: their attempts point at the world's questions.
      async () => student && (await deleteUser(admin, student.id)),
      async () => adminUser && (await deleteUser(admin, adminUser.id)),
      async () => resetUser && (await deleteUser(admin, resetUser.id)),
      async () => {
        if (!world) return;
        const { error } = await admin
          .from("blog_posts")
          .delete()
          .like("title", `E2E ${world.tag}%`);
        if (error) throw new Error(`deleting the post: ${error.code}`);
      },
      async () => world && (await deleteWorld(admin, world.subjectId)),
    ]);
  });

  test("public pages: the homepage, login, register, forgot password and the eight static pages", async () => {
    await check(visitor, "(marketing)", "/");
    await check(visitor, "(auth)/login", "/login");
    await check(visitor, "(auth)/register", "/register");
    await check(visitor, "(auth)/forgot-password", "/forgot-password");
    for (const name of [
      "about",
      "terms",
      "privacy",
      "cookies",
      "refund-policy",
      "disclaimer",
      "contact",
      "copyright",
    ]) {
      await check(visitor, `(marketing)/${name}`, `/${name}`);
    }
    await check(visitor, "(marketing)/blog", "/blog");
    await check(visitor, "(marketing)/blog/[slug]", `/blog/${postSlug}`);
  });

  test("the register form with every error showing", async () => {
    await visitor.setViewportSize({ width: 320, height: 800 });
    await visitor.goto("/register");
    await visitor.getByRole("button", { name: "Create account" }).click();
    await expect(
      visitor.getByText("Please fix the highlighted fields."),
    ).toBeVisible();
    // The three student details (DEC-72) are among the errors the layout is checked with.
    await expect(visitor.getByText("Choose your state.")).toBeVisible();
    expect(await sideways(visitor)).toBeLessThanOrEqual(0);
  });

  test("reset password, reached the way the email link does", async ({
    browser,
  }) => {
    const context = await browser.newContext();
    const on = await context.newPage();
    try {
      await on.goto(await recoveryLink(admin, resetUser.email));
      await expect(on).toHaveURL(/\/reset-password/);
      await check(on, "(auth)/reset-password", "/reset-password");
    } finally {
      await context.close();
    }
  });

  test("student pages: dashboard, plans, practice, tests, bookmarks", async () => {
    await check(page, "(student)/dashboard", "/dashboard");
    await check(page, "(student)/subscribe", "/subscribe");
    await check(page, "(student)/practice/(list)", "/practice");
    await check(page, "(student)/tests/(list)", "/tests");
    await check(page, "(student)/papers", "/papers");
    await check(page, "(student)/bookmarks", "/bookmarks");
  });

  test("a practice session, a test, a running test and its result", async () => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/practice");
    await page
      .getByLabel("Subject", { exact: true })
      .selectOption({ label: world.subjectName });
    await page.getByRole("button", { name: "Start practice" }).click();
    await expect(page).toHaveURL(/\/practice\/[0-9a-f-]{36}$/);
    practiceUrl = new URL(page.url()).pathname;
    // The long words are really on the page, so the width checks below are not vacuous.
    await expect(page.locator("main")).toContainText(LONG_STEM_WORD);
    await expect(page.locator("main")).toContainText(LONG_OPTION_WORD);
    await check(page, "(student)/practice/[attemptId]", practiceUrl);

    // After an answer is checked: the explanation is on the page.
    await page.setViewportSize({ width: 320, height: 800 });
    await page.goto(practiceUrl);
    await page.getByRole("radio").first().check();
    await page.getByRole("button", { name: "Check", exact: true }).click();
    await expect(page.locator("main")).toContainText(world.marker);
    expect(
      await sideways(page),
      "an answered practice question",
    ).toBeLessThanOrEqual(0);

    // The summary, after the session is finished.
    await page
      .getByRole("button", { name: "Finish session", exact: true })
      .click();
    await page.getByRole("button", { name: "Yes, finish" }).click();
    await expect(page.getByText(world.marker).first()).toBeVisible();
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 800 });
      await page.reload();
      expect(
        await sideways(page),
        `the summary at ${width}px`,
      ).toBeLessThanOrEqual(0);
    }

    await check(page, "(student)/tests/[testId]", `/tests/${testRow.id}`);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`/tests/${testRow.id}`);
    await page
      .getByRole("button", { name: "Start the test", exact: true })
      .click();
    await expect(page).toHaveURL(/\/attempts\/[0-9a-f-]{36}$/);
    attemptUrl = new URL(page.url()).pathname;
    await check(page, "(student)/attempts/[attemptId]", attemptUrl);

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(attemptUrl);
    await page
      .getByRole("button", { name: "Submit test", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Submit the test", exact: true })
      .click();
    await expect(page).toHaveURL(/\/results\/[0-9a-f-]{36}$/);
    resultsUrl = new URL(page.url()).pathname;
    await expect(page.locator("main")).toContainText(LONG_STEM_WORD);
    await expect(page.locator("main")).toContainText(LONG_OPTION_WORD);
    await check(page, "(student)/results/[attemptId]", resultsUrl);
  });

  test("admin pages: the overview, subjects, questions, tests, people and reports", async () => {
    await check(adminPage, "admin/(overview)", "/admin");
    await check(adminPage, "admin/subjects", "/admin/subjects");
    await check(
      adminPage,
      "admin/subjects/[id]",
      `/admin/subjects/${world.subjectId}`,
    );
    await check(adminPage, "admin/questions", "/admin/questions");
    await check(adminPage, "admin/questions/new", "/admin/questions/new");
    await check(
      adminPage,
      "admin/questions/[id]",
      `/admin/questions/${world.questions[0].id}`,
    );
    await check(adminPage, "admin/questions/import", "/admin/questions/import");
    await check(adminPage, "admin/tests", "/admin/tests");
    await check(adminPage, "admin/tests/new", "/admin/tests/new");
    await check(adminPage, "admin/tests/[id]", `/admin/tests/${testRow.id}`);
    await check(adminPage, "admin/students", "/admin/students");
    await check(adminPage, "admin/subscriptions", "/admin/subscriptions");
    await check(adminPage, "admin/reports", "/admin/reports");
    await check(adminPage, "admin/referrals", "/admin/referrals");
    await check(adminPage, "admin/blogs", "/admin/blogs");
    await check(adminPage, "admin/blogs/new", "/admin/blogs/new");
    await check(adminPage, "admin/blogs/[id]", `/admin/blogs/${postId}`);
  });

  test("the question form on the edit page, and the open admin menu, fit a phone", async () => {
    await adminPage.setViewportSize({ width: 320, height: 800 });
    await adminPage.goto(`/admin/questions/${world.questions[0].id}`);
    await adminPage.getByRole("heading", { name: "Edit question" }).waitFor();
    expect(await sideways(adminPage)).toBeLessThanOrEqual(0);
    await adminPage.getByRole("button", { name: /menu/i }).first().click();
    await expect(
      adminPage.getByRole("navigation", { name: "Admin" }),
    ).toBeVisible();
    expect(await sideways(adminPage)).toBeLessThanOrEqual(0);
  });

  test("every page of the app is in this file", async () => {
    // The page folders of the app, as patterns (route groups kept, as in COVERED above).
    const found: string[] = [];
    const walk = (dir: string, prefix: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        if (entry.isDirectory()) {
          walk(join(dir, entry.name), `${prefix}${entry.name}/`);
        } else if (entry.name === "page.tsx") {
          found.push(prefix.replace(/\/$/, ""));
        }
      }
    };
    walk(join(process.cwd(), "src/app"), "");
    // Route groups ((student), (auth)) are kept in COVERED for the pages inside a group,
    // but (marketing) is the home page itself.
    const pages = found.map((folder) => folder || "(root)");
    const missing = pages.filter((folder) => !COVERED.includes(folder));
    expect(missing).toEqual([]);
  });
});
