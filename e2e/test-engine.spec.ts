import { runAll } from "./helpers/cleanup";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { adminClient, type Admin } from "./helpers/admin";
import {
  collectResponses,
  markersIn,
  openSession,
  shownQuestion,
} from "./helpers/app";
import { attemptRows, latestAttempt, resetActivity } from "./helpers/db";
import {
  createUser,
  deleteUser,
  setPlan,
  type TestUser,
} from "./helpers/users";
import {
  createTest,
  createWorld,
  deleteWorld,
  type World,
} from "./helpers/world";

// The timed test engine (W3-02) and its results (W3-03): the server-side deadline, the
// autosave, the final submit, expiry, and that the answers stay hidden until the end
// (AC-TEST-03 to 07). One student and one login for the file; state is reset between tests.
const QUESTIONS = 5;

test.describe("timed tests", () => {
  let admin: Admin;
  let world: World;
  let testRow: { id: string; title: string };
  let student: TestUser;
  let context: BrowserContext;
  let page: Page;

  test.beforeAll(async ({ browser }) => {
    admin = adminClient();
    world = await createWorld(admin, 6);
    testRow = await createTest(admin, world, {
      questionCount: QUESTIONS,
      minutes: 10,
    });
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

  const q = (n: number) => world.questions[n - 1];
  const nav = (on: Page, position: number, state?: string) =>
    on.getByRole("button", {
      name: new RegExp(`^Question ${position}, ${state ?? ""}`),
    });
  const saved = (on: Page) => on.getByText("All answers saved");

  // Seconds on the clock, from "9:58" or "1:02:03".
  async function clock(on: Page): Promise<number> {
    const text = await on.getByRole("timer").innerText();
    return text
      .split(":")
      .reduce((total, part) => total * 60 + Number(part), 0);
  }

  // Opens the test from the list, starts it and waits for the first question and a
  // running clock. Returns the attempt's address.
  async function startTest(on: Page = page): Promise<string> {
    await on.goto("/tests");
    await on.getByRole("link", { name: testRow.title }).first().click();
    await on
      .getByRole("button", { name: "Start the test", exact: true })
      .click();
    await expect(on).toHaveURL(/\/attempts\/[0-9a-f-]{36}$/);
    await expect(on.getByRole("timer")).toHaveText(/^\d+:\d\d(:\d\d)?$/);
    return new URL(on.url()).pathname;
  }

  async function choose(on: Page, key: string) {
    await on.getByRole("radio", { name: new RegExp(`^${key}\\.`) }).check();
  }

  async function chooseCorrect(on: Page) {
    const n = await shownQuestion(on, world.tag);
    await choose(on, q(n).correct);
    return n;
  }

  async function submit(on: Page = page) {
    await on.getByRole("button", { name: "Submit test", exact: true }).click();
    await on
      .getByRole("button", { name: "Submit the test", exact: true })
      .click();
    await expect(on).toHaveURL(/\/results\/[0-9a-f-]{36}$/);
  }

  async function attemptId(on: Page = page) {
    return new URL(on.url()).pathname.split("/").pop()!;
  }

  test("the clock, the five navigator states, and a refresh that resumes with the time and answers", async () => {
    await startTest();
    const start = await clock(page);
    expect(start).toBeLessThanOrEqual(600);
    expect(start).toBeGreaterThan(540);

    // 1: answered. 2: marked. 3: answered and marked. 4: visited, not answered. 5: not visited.
    await chooseCorrect(page);
    await expect(saved(page)).toBeVisible();
    await nav(page, 2).click();
    await page
      .getByRole("button", { name: "Mark for review", exact: true })
      .click();
    await expect(saved(page)).toBeVisible();
    await nav(page, 3).click();
    await chooseCorrect(page);
    await page
      .getByRole("button", { name: "Mark for review", exact: true })
      .click();
    await expect(saved(page)).toBeVisible();
    await nav(page, 4).click();

    const states = async (on: Page) =>
      Promise.all(
        [1, 2, 3, 4, 5].map(async (i) =>
          (await nav(on, i).getAttribute("aria-label"))!.replace(
            /^Question \d, /,
            "",
          ),
        ),
      );
    expect(await states(page)).toEqual([
      "answered",
      "marked for review",
      "answered and marked for review",
      "not answered",
      "not visited",
    ]);

    // What the database holds, and that nothing is judged before the end.
    const attempt = await latestAttempt(admin, student.id);
    const rows = await attemptRows(admin, attempt!.id);
    expect(
      rows.map((r) => [r.selected_option !== null, r.marked_for_review]),
    ).toEqual([
      [true, false],
      [false, true],
      [true, true],
      [false, false],
      [false, false],
    ]);
    expect(rows.every((r) => r.is_correct === null)).toBe(true);

    // A refresh keeps the answers and the marks and the clock keeps running. "Not
    // visited" is not stored: a resumed attempt only knows answered or marked ones.
    await page.reload();
    await expect(page.getByRole("timer")).toHaveText(/^\d+:\d\d$/);
    expect(await clock(page)).toBeLessThanOrEqual(start);
    expect(await clock(page)).toBeGreaterThan(start - 120);
    expect(await states(page)).toEqual([
      "answered",
      "marked for review",
      "answered and marked for review",
      "not visited",
      "not visited",
    ]);
  });

  test("no explanation or key reaches the browser until the test is submitted, and all do after", async () => {
    const responses = collectResponses(page);
    await startTest();
    await chooseCorrect(page);
    await expect(saved(page)).toBeVisible();
    await nav(page, 2).click();
    await choose(page, q(await shownQuestion(page, world.tag)).wrong);
    await expect(saved(page)).toBeVisible();
    await page.reload();
    await expect(page.getByRole("timer")).toHaveText(/^\d+:\d\d$/);

    // The result page of a test that is still running sends the student back, and the
    // answer key is not read for it.
    const running = await attemptId(page);
    await page.goto(`/results/${running}`);
    await expect(page).toHaveURL(new RegExp(`/attempts/${running}$`));
    await expect(page.getByRole("timer")).toHaveText(/^\d+:\d\d$/);

    const during = await responses.snapshot();
    expect(markersIn(during, world.marker)).toEqual([]);
    expect(
      during.filter((text) =>
        /correct_option|correctOption|is_correct/.test(text),
      ),
    ).toEqual([]);
    await expect(page.locator("main")).not.toContainText(world.marker);

    // The same page after the end shows every explanation: the audit can see them.
    await submit();
    const after = await page.locator("main").innerText();
    expect(markersIn([after], world.marker)).toHaveLength(QUESTIONS);
    await responses.stop();
  });

  test("autosave with the connection down: 'not saved', then stored when it returns", async () => {
    await startTest();
    const n = await shownQuestion(page, world.tag);
    await context.setOffline(true);
    await choose(page, q(n).correct);
    await expect(page.getByText("Not saved, trying again")).toBeVisible();
    // The page stays, the choice stays, and nothing was stored.
    await expect(
      page.getByRole("radio", { name: new RegExp(`^${q(n).correct}\\.`) }),
    ).toBeChecked();
    const attempt = await latestAttempt(admin, student.id);
    expect(
      (await attemptRows(admin, attempt!.id)).every(
        (r) => r.selected_option === null,
      ),
    ).toBe(true);

    await context.setOffline(false);
    await expect(saved(page)).toBeVisible({ timeout: 40_000 });
    const rows = await attemptRows(admin, attempt!.id);
    expect(rows.filter((r) => r.selected_option === q(n).correct)).toHaveLength(
      1,
    );
  });

  test("the final submit carries an answer whose saves never got through", async () => {
    await startTest();
    const n = await shownQuestion(page, world.tag);
    // Only the save requests are refused (their body has "marked" and no "answers").
    await page.route("**/attempts/**", async (route) => {
      const body = route.request().postData() ?? "";
      if (
        route.request().method() === "POST" &&
        body.includes('"marked"') &&
        !body.includes('"answers"')
      ) {
        await route.abort();
      } else {
        await route.continue();
      }
    });
    await choose(page, q(n).correct);
    await expect(page.getByText("Not saved, trying again")).toBeVisible();
    const attempt = await latestAttempt(admin, student.id);
    expect(
      (await attemptRows(admin, attempt!.id)).every(
        (r) => r.selected_option === null,
      ),
    ).toBe(true);

    await submit();
    await page.unroute("**/attempts/**");
    const rows = await attemptRows(admin, attempt!.id);
    expect(
      rows.filter(
        (r) => r.selected_option === q(n).correct && r.is_correct === true,
      ),
    ).toHaveLength(1);
    expect(await latestAttempt(admin, student.id)).toMatchObject({
      status: "submitted",
      correct_count: 1,
      incorrect_count: 0,
      skipped_count: QUESTIONS - 1,
    });
  });

  test("two tabs: a submit in one finishes the other, with the same result and no error", async () => {
    const path = await startTest();
    const other = await context.newPage();
    await other.goto(path);
    await expect(other.getByRole("timer")).toHaveText(/^\d+:\d\d$/);

    await chooseCorrect(page);
    await expect(saved(page)).toBeVisible();
    await submit();

    // The other tab still shows the running test. It answers ANOTHER question: its save
    // finds the test closed, hands in what is saved, and lands on the same result.
    await nav(other, 2).click();
    await chooseCorrect(other);
    await expect(other).toHaveURL(/\/results\/[0-9a-f-]{36}$/);
    await expect(other.getByText("Your test was submitted.")).toBeVisible();
    // Next announces every page change in an invisible alert of its own: only the
    // page's content counts.
    await expect(other.locator("main").getByRole("alert")).toHaveCount(0);

    // Only the first tab's answer is stored: the late answer of the other tab (to the
    // second question) was not accepted.
    const attempt = await latestAttempt(admin, student.id);
    const rows = await attemptRows(admin, attempt!.id);
    expect(rows.filter((r) => r.selected_option !== null)).toHaveLength(1);
    expect(rows[0].selected_option).not.toBeNull();
    expect(rows[1].selected_option).toBeNull();
    await other.close();
  });

  test("one test at a time: a second start is refused and points to the running one", async () => {
    await page.goto(`/tests`);
    await page.getByRole("link", { name: testRow.title }).first().click();
    await expect(page).toHaveURL(/\/tests\/[0-9a-f-]{36}$/);
    const detailsUrl = page.url();
    const stale = await context.newPage();
    await stale.goto(detailsUrl);
    await expect(
      stale.getByRole("button", { name: "Start the test", exact: true }),
    ).toBeVisible();

    await page
      .getByRole("button", { name: "Start the test", exact: true })
      .click();
    await expect(page).toHaveURL(/\/attempts\//);

    await stale
      .getByRole("button", { name: "Start the test", exact: true })
      .click();
    await expect(
      stale.getByText(
        "You already have a test in progress. Finish it before starting another.",
      ),
    ).toBeVisible();
    await expect(
      stale.getByRole("link", { name: "Go to your test" }),
    ).toBeVisible();
    await stale.goto("/tests");
    await expect(stale.getByText("You have a test in progress")).toBeVisible();
    await stale.close();
    expect((await latestAttempt(admin, student.id))?.status).toBe(
      "in_progress",
    );
  });

  test("when the time runs out the test is handed in by itself", async () => {
    await startTest();
    await chooseCorrect(page);
    await expect(saved(page)).toBeVisible();
    const id = await attemptId(page);
    // The deadline moves to ten seconds from now; the page loads it and counts down.
    const { error } = await admin
      .from("attempts")
      .update({ deadline_at: new Date(Date.now() + 10_000).toISOString() })
      .eq("id", id);
    expect(error).toBeNull();
    await page.reload();

    await expect(page).toHaveURL(/\/results\/[0-9a-f-]{36}$/, {
      timeout: 60_000,
    });
    await expect(
      page.getByText(/Your test was submitted|The time ran out/),
    ).toBeVisible();
    const attempt = await latestAttempt(admin, student.id);
    expect(attempt).toMatchObject({
      correct_count: 1,
      incorrect_count: 0,
      skipped_count: QUESTIONS - 1,
    });
    // Handed in by the page at zero ("submitted"), or finished by the server when the
    // reload itself came after the grace period ("expired"): either way, judged.
    expect(["submitted", "expired"]).toContain(attempt!.status);
  });

  test("a test left open past its deadline is finished, judged on what was saved, when the student returns", async () => {
    const path = await startTest();
    await chooseCorrect(page);
    await expect(saved(page)).toBeVisible();
    const id = path.split("/").pop()!;
    // Past the deadline and the five seconds of grace, with the page closed.
    const past = new Date(Date.now() - 20_000).toISOString();
    await page.goto("/dashboard");
    const { error } = await admin
      .from("attempts")
      .update({ deadline_at: past })
      .eq("id", id);
    expect(error).toBeNull();

    await page.goto(`/results/${id}`);
    await expect(page.getByText("The time ran out.")).toBeVisible();
    const attempt = await latestAttempt(admin, student.id);
    expect(attempt).toMatchObject({
      status: "expired",
      correct_count: 1,
      incorrect_count: 0,
      skipped_count: QUESTIONS - 1,
    });

    // It no longer blocks the next one.
    await startTest();
    await expect(page).toHaveURL(/\/attempts\//);
  });

  test("a plan that ends in the middle of a test does not stop it", async () => {
    await startTest();
    await chooseCorrect(page);
    await expect(saved(page)).toBeVisible();
    await setPlan(admin, student.id, "expired");

    await page.reload();
    await expect(page.getByRole("timer")).toHaveText(/^\d+:\d\d$/);
    await nav(page, 2).click();
    await chooseCorrect(page);
    await expect(saved(page)).toBeVisible();
    await submit();
    expect(await latestAttempt(admin, student.id)).toMatchObject({
      status: "submitted",
      correct_count: 2,
    });

    // A new one cannot be started without a plan.
    await page.goto("/tests");
    await expect(
      page.getByText("Tests need an active subscription."),
    ).toBeVisible();
  });

  test("another student cannot open the attempt or its result", async ({
    browser,
  }) => {
    await startTest();
    const id = await attemptId(page);
    const other = await createUser(admin);
    try {
      const session = await openSession(browser, other);
      for (const path of [`/attempts/${id}`, `/results/${id}`]) {
        const response = await session.page.goto(path);
        expect(response?.status(), path).toBe(404);
      }
      await session.context.close();
    } finally {
      await deleteUser(admin, other.id);
    }
  });
});
