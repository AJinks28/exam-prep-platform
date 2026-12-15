import { runAll } from "./helpers/cleanup";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { adminClient, type Admin } from "./helpers/admin";
import {
  collectResponses,
  markersIn,
  openSession,
  shownQuestion,
} from "./helpers/app";
import {
  attemptRows,
  bookmarkCount,
  latestAttempt,
  openReports,
  resetActivity,
} from "./helpers/db";
import {
  createUser,
  deleteUser,
  setPlan,
  type TestUser,
} from "./helpers/users";
import { createWorld, deleteWorld, type World } from "./helpers/world";

// Practice mode (W2-05), bookmarks (W2-06) and report-a-question (W3-04): the checks that
// found real bugs, as a repeatable suite. One student and one login for the whole file
// (the sign-in rate limit is per IP); the state is reset between tests.
test.describe("practice", () => {
  let admin: Admin;
  let world: World;
  let student: TestUser;
  let context: BrowserContext;
  let page: Page;

  test.beforeAll(async ({ browser }) => {
    admin = adminClient();
    world = await createWorld(admin, 6);
    student = await createUser(admin);
    ({ context, page } = await openSession(browser, student));
  });

  test.afterAll(async () => {
    await runAll([
      async () => void (await context?.close()),
      async () => student && (await deleteUser(admin, student.id)),
      async () => world && (await deleteWorld(admin, world.subjectId)),
    ]);
  });

  test.beforeEach(async () => {
    await resetActivity(admin, student.id);
    await setPlan(admin, student.id, "active");
  });

  // Starts a session on the test content and waits for the first question.
  async function startSession(count: number, on: Page = page) {
    await on.goto("/practice");
    await on
      .getByLabel("Subject", { exact: true })
      .selectOption({ label: world.subjectName });
    await on.getByRole("button", { name: /^Start/ }).click();
    await expect(on).toHaveURL(/\/practice\/[0-9a-f-]{36}$/);
    await expect(
      on.getByRole("button", { name: "Check", exact: true }),
    ).toBeVisible();
  }

  async function answer(on: Page, key: string) {
    await on.getByRole("radio", { name: new RegExp(`^${key}\\.`) }).check();
  }

  const q = (n: number) => world.questions[n - 1];

  test("Check shows the right option and the explanation of that question only", async () => {
    const responses = collectResponses(page);
    await startSession(3);

    // Before any answer: no explanation anywhere (page, document, data the page received).
    const first = await shownQuestion(page, world.tag);
    expect(markersIn(await responses.snapshot(), world.marker)).toEqual([]);
    await expect(page.locator("main")).not.toContainText(world.marker);

    await answer(page, q(first).correct);
    await page.getByRole("button", { name: "Check", exact: true }).click();
    await expect(page.locator("main")).toContainText(
      `${world.marker} #${first}`,
    );
    // The explanation of the question just answered, and no other.
    expect(markersIn(await responses.snapshot(), world.marker)).toEqual([
      first,
    ]);

    // After a reload the page holds only what was answered.
    await page.reload();
    expect(markersIn(await responses.snapshot(), world.marker)).toEqual([
      first,
    ]);
    await responses.stop();

    const attempt = await latestAttempt(admin, student.id);
    expect(attempt).toMatchObject({ mode: "practice", status: "in_progress" });
    const rows = await attemptRows(admin, attempt!.id);
    expect(rows.filter((r) => r.selected_option !== null)).toHaveLength(1);
    expect(rows.find((r) => r.selected_option !== null)).toMatchObject({
      selected_option: q(first).correct,
      is_correct: true,
    });
  });

  test("skipping and coming back, then a summary that matches what was answered", async () => {
    await startSession(3);
    const nav = (n: number) =>
      page.getByRole("button", { name: new RegExp(`^Question ${n}, `) });

    const first = await shownQuestion(page, world.tag);
    await page.getByRole("button", { name: "Skip", exact: true }).click();
    const second = await shownQuestion(page, world.tag);
    expect(second).not.toBe(first);
    await answer(page, q(second).correct);
    await page.getByRole("button", { name: "Check", exact: true }).click();
    await expect(page.locator("main")).toContainText(
      `${world.marker} #${second}`,
    );

    // Back to the skipped question and answer it wrongly.
    await nav(1).click();
    expect(await shownQuestion(page, world.tag)).toBe(first);
    await answer(page, q(first).wrong);
    await page.getByRole("button", { name: "Check", exact: true }).click();
    await expect(page.locator("main")).toContainText(
      `${world.marker} #${first}`,
    );

    // The rest are never answered (a session is the whole subject, DEC-84). Finish.
    await page
      .getByRole("button", { name: "Finish session", exact: true })
      .click();
    await page.getByRole("button", { name: "Yes, finish" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Practice summary",
    );

    const summary = await page.locator("main").innerText();
    // 1 right, 1 wrong, the rest skipped: accuracy ignores the skipped ones.
    const skipped = world.questions.length - 2;
    expect(skipped).toBeGreaterThan(0);
    expect(summary).toMatch(/Correct\s*1/);
    expect(summary).toMatch(/Incorrect\s*1/);
    expect(summary).toMatch(new RegExp(`Skipped\\s*${skipped}`));
    expect(summary).toMatch(/Accuracy\s*50%/);
    // The key of an answered question is shown; the skipped question's is not.
    expect(markersIn([summary], world.marker)).toEqual(
      [first, second].sort((a, b) => a - b),
    );

    const attempt = await latestAttempt(admin, student.id);
    expect(attempt).toMatchObject({
      status: "submitted",
      correct_count: 1,
      incorrect_count: 1,
      skipped_count: skipped,
    });
  });

  test("a bookmark is kept across a reload and listed, and can be removed", async () => {
    await startSession(1);
    const n = await shownQuestion(page, world.tag);
    await page.getByRole("button", { name: "Bookmark", exact: true }).click();
    await expect(
      page.getByRole("button", { name: "Bookmarked", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    await page.reload();
    await expect(
      page.getByRole("button", { name: "Bookmarked", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(await bookmarkCount(admin, student.id)).toBe(1);

    await page.goto("/bookmarks");
    await expect(page.locator("main")).toContainText(`question ${n}:`);
    await page.getByRole("button", { name: /^Remove/ }).click();
    await expect(page.locator("main")).not.toContainText(`question ${n}:`);
    expect(await bookmarkCount(admin, student.id)).toBe(0);
  });

  test("with the connection down Check shows a message and keeps the question; it works again after", async () => {
    await startSession(2);
    const n = await shownQuestion(page, world.tag);
    await answer(page, q(n).correct);
    await context.setOffline(true);
    await page.getByRole("button", { name: "Check", exact: true }).click();
    await expect(page.getByText("Could not reach the server")).toBeVisible();
    // Still the same question, with the answer still chosen: nothing was lost.
    expect(await shownQuestion(page, world.tag)).toBe(n);
    await expect(
      page.getByRole("radio", { name: new RegExp(`^${q(n).correct}\\.`) }),
    ).toBeChecked();

    await context.setOffline(false);
    await page.getByRole("button", { name: "Check", exact: true }).click();
    await expect(page.locator("main")).toContainText(`${world.marker} #${n}`);
  });

  test("a report is validated, saved once, and a second tab cannot add a duplicate", async () => {
    await startSession(2);
    // A second tab on the same session, opened before anything is reported.
    const stale = await context.newPage();
    await stale.goto(page.url());
    await expect(
      stale.getByRole("button", { name: "Report", exact: true }),
    ).toBeVisible();

    await page.getByRole("button", { name: "Report", exact: true }).click();
    await page.getByRole("button", { name: "Send report" }).click();
    await expect(
      page.getByText("Tell us what is wrong with this question."),
    ).toBeVisible();
    await page
      .getByLabel("What is wrong with this question?")
      .fill("Option B and C read the same.");
    await page.getByRole("button", { name: "Send report" }).click();
    await expect(page.getByText("You reported this question")).toBeVisible();
    expect(await openReports(admin, student.id)).toHaveLength(1);

    // The stale tab still offers the button: sending is answered as already reported.
    await stale.getByRole("button", { name: "Report", exact: true }).click();
    await stale
      .getByLabel("What is wrong with this question?")
      .fill("Same problem, from the other tab.");
    await stale.getByRole("button", { name: "Send report" }).click();
    await expect(stale.getByText("You reported this question")).toBeVisible();
    expect(await openReports(admin, student.id)).toHaveLength(1);
    await stale.close();
  });

  test("a student whose plan ended is stopped, and still sees their dashboard", async () => {
    await setPlan(admin, student.id, "expired");
    await page.goto("/practice");
    await expect(
      page.getByText("Practice needs an active subscription."),
    ).toBeVisible();
    await page.goto("/tests");
    await expect(
      page.getByText("Tests need an active subscription."),
    ).toBeVisible();
    await page.goto("/dashboard");
    await expect(page.getByText(/Your plan ended on/)).toBeVisible();
  });

  test("the dashboard counts a finished session", async () => {
    await startSession(2);
    const first = await shownQuestion(page, world.tag);
    await answer(page, q(first).correct);
    await page.getByRole("button", { name: "Check", exact: true }).click();
    await expect(page.locator("main")).toContainText(
      `${world.marker} #${first}`,
    );
    // The question that is not answered yet, by its number in the session.
    await page
      .getByRole("button", { name: /^Question \d+, not answered$/ })
      .first()
      .click();
    const second = await shownQuestion(page, world.tag);
    expect(second).not.toBe(first);
    await answer(page, q(second).wrong);
    await page.getByRole("button", { name: "Check", exact: true }).click();
    await expect(page.locator("main")).toContainText(
      `${world.marker} #${second}`,
    );
    await page
      .getByRole("button", { name: "Finish session", exact: true })
      .click();
    await page.getByRole("button", { name: "Yes, finish" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Practice summary",
    );

    await page.goto("/dashboard");
    const numbers = (
      await page.locator("section[aria-labelledby=numbers]").innerText()
    ).replace(/\s+/g, " ");
    expect(numbers).toContain("MCQs attempted 2");
    expect(numbers).toContain("Correct 1");
    expect(numbers).toContain("Incorrect 1");
    expect(numbers).toContain("Accuracy 50%");
  });
});
