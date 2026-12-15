import { runAll } from "./helpers/cleanup";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { adminClient, NAME_PREFIX, type Admin } from "./helpers/admin";
import { openSession, shownQuestion } from "./helpers/app";
import {
  attemptRows,
  bookmarkCount,
  latestAttempt,
  openReports,
  resetActivity,
} from "./helpers/db";
import { createUser, deleteUser, type TestUser } from "./helpers/users";
import { createWorld, deleteWorld, type World } from "./helpers/world";

// Practice by chapter, by difficulty and at random (AC-TEST-02), the results of a finished
// test with its per-question review (AC-TEST-06), bookmarking and reporting from the
// results (AC-TEST-08) and the dashboard figures checked against the database
// (AC-TEST-09). Before W5-02 these were checked by hand in Weeks 2 and 3 only (the
// practice by subject, the timer and the navigator have their own specs).
// The world's subject has two chapters: A with six published questions (difficulty by
// number: 1 medium, 2 hard, 3 easy, 4 medium, 5 hard, 6 easy) and B with two published
// hard questions and one draft. One student, one login; activity is reset between tests.
// The tests run in order and share fixtures: run the whole file, not one test of it.
const DIFFICULTY = ["easy", "medium", "hard"] as const;

test.describe("practice start modes, results and the dashboard", () => {
  let admin: Admin;
  let world: World;
  let student: TestUser;
  let context: BrowserContext;
  let page: Page;
  let chapterB: { id: string; name: string };
  const bQuestions: { id: string; stem: string; status: string }[] = [];
  let testRow: { id: string; title: string };

  test.beforeAll(async ({ browser }) => {
    admin = adminClient();
    world = await createWorld(admin, 6);
    student = await createUser(admin);

    const name = `Chapter B ${world.tag}`;
    const chapter = await admin
      .from("chapters")
      .insert({ subject_id: world.subjectId, name, display_order: 2 })
      .select("id")
      .single();
    if (chapter.error) throw new Error("creating chapter B");
    chapterB = { id: chapter.data.id, name };
    for (const [index, status] of (
      ["published", "published", "draft"] as const
    ).entries()) {
      const stem = `E2E ${world.tag} chapB item ${index + 1}`;
      const question = await admin
        .from("questions")
        .insert({
          subject_id: world.subjectId,
          chapter_id: chapterB.id,
          stem,
          options: ["A", "B", "C", "D"].map((key) => ({
            key,
            text: `Option ${key}`,
          })),
          difficulty: "hard",
          status,
        })
        .select("id")
        .single();
      if (question.error) throw new Error("creating a chapter B question");
      const solution = await admin.from("question_solutions").insert({
        question_id: question.data.id,
        correct_option: "A",
        explanation: `${world.marker} chapB ${index + 1}`,
      });
      if (solution.error) throw new Error("creating a chapter B answer key");
      bQuestions.push({ id: question.data.id, stem, status });
    }
    // A chapter test on chapter A only, so the test never draws chapter B's questions
    // (their stems are not the ones the helpers read).
    const made = await admin
      .from("tests")
      .insert({
        title: `${NAME_PREFIX}${world.tag} chapter test`,
        test_type: "chapter",
        subject_id: world.subjectId,
        chapter_id: world.chapterId,
        duration_minutes: 10,
        question_count: 6,
        is_published: true,
      })
      .select("id, title")
      .single();
    if (made.error) throw new Error("creating the test");
    testRow = made.data;
    ({ context, page } = await openSession(browser, student));
  });

  test.afterAll(async () => {
    await runAll([
      async () => void (await context?.close()),
      async () => student && (await resetActivity(admin, student.id)),
      async () => student && (await deleteUser(admin, student.id)),
      async () => world && (await deleteWorld(admin, world.subjectId)),
    ]);
  });

  const q = (n: number) => world.questions[n - 1];

  async function startPractice(options: {
    chapter?: string;
    difficulty?: string;
    count: number;
    subject?: string;
  }) {
    await page.goto("/practice");
    if (options.subject !== "random") {
      await page
        .getByLabel("Subject", { exact: true })
        .selectOption({ label: options.subject ?? world.subjectName });
    }
    if (options.chapter) {
      await page
        .getByLabel("Chapter", { exact: true })
        .selectOption({ label: options.chapter });
    }
    if (options.difficulty) {
      await page
        .getByLabel("Difficulty", { exact: true })
        .selectOption(options.difficulty);
    }
    await page.getByRole("button", { name: "Start practice" }).click();
  }

  async function sessionQuestionIds() {
    await expect(page).toHaveURL(/\/practice\/[0-9a-f-]{36}$/);
    const attempt = await latestAttempt(admin, student.id);
    const rows = await attemptRows(admin, attempt?.id as string);
    return { attempt, ids: rows.map((row) => row.question_id) };
  }

  test.describe("practice start modes (AC-TEST-02)", () => {
    test.beforeEach(async () => {
      await resetActivity(admin, student.id);
    });

    test("by chapter: only that chapter's published questions, never its draft", async () => {
      await startPractice({ chapter: chapterB.name, count: 5 });
      const { attempt, ids } = await sessionQuestionIds();
      const published = bQuestions
        .filter((b) => b.status === "published")
        .map((b) => b.id);
      expect([...ids].sort()).toEqual([...published].sort());
      expect(attempt?.total_questions).toBe(2);
      const draft = bQuestions.find((b) => b.status === "draft");
      expect(ids).not.toContain(draft?.id);
    });

    test("by difficulty: only questions of that difficulty", async () => {
      await startPractice({ difficulty: "easy", count: 6 });
      const { ids } = await sessionQuestionIds();
      const easy = world.questions
        .filter((_, i) => DIFFICULTY[(i + 1) % 3] === "easy")
        .map((x) => x.id);
      expect(easy).toHaveLength(2);
      expect([...ids].sort()).toEqual([...easy].sort());
    });

    test("when nothing matches it says so and keeps the choices", async () => {
      await startPractice({
        chapter: chapterB.name,
        difficulty: "easy",
        count: 3,
      });
      await expect(
        page.getByText(/No published questions match/),
      ).toBeVisible();
      await expect(page).toHaveURL(/\/practice$/);
      await expect(page.getByLabel("Subject", { exact: true })).toHaveValue(
        world.subjectId,
      );
      await expect(page.getByLabel("Chapter", { exact: true })).toHaveValue(
        chapterB.id,
      );
      await expect(page.getByLabel("Difficulty", { exact: true })).toHaveValue(
        "easy",
      );
      expect(await latestAttempt(admin, student.id)).toBeNull();
    });

    test("a subject alone: every published question of the subject, each once, in positions 1 to n (DEC-84)", async () => {
      await startPractice({ count: 0 });
      await expect(page).toHaveURL(/\/practice\/[0-9a-f-]{36}$/);
      const attempt = await latestAttempt(admin, student.id);
      const rows = await attemptRows(admin, attempt?.id as string);
      // Chapter A's six and chapter B's two published questions; not B's draft.
      const expected =
        world.questions.length +
        bQuestions.filter((question) => question.status === "published").length;
      expect(rows.map((row) => row.position)).toEqual(
        Array.from({ length: expected }, (_, index) => index + 1),
      );
      expect(new Set(rows.map((row) => row.question_id)).size).toBe(expected);
      expect(attempt?.total_questions).toBe(expected);
    });

    test("without a subject nothing can be started", async () => {
      await page.goto("/practice");
      await expect(
        page.getByRole("button", { name: "Start practice" }),
      ).toBeDisabled();
    });
  });

  test.describe("a finished test: results, review, bookmark, report and the dashboard", () => {
    // Position 1 right, 2 wrong, 3 skipped. Remembers which question was where.
    const shown: { n: number; answer: string | null }[] = [];
    let attemptId = "";

    async function pick(key: string) {
      await page.getByRole("radio", { name: new RegExp(`^${key}\\.`) }).check();
      await expect(page.getByText("All answers saved")).toBeVisible();
    }

    test("take the test: one right, one wrong, one skipped", async () => {
      shown.length = 0;
      await resetActivity(admin, student.id);
      await page.goto("/tests");
      await page.getByRole("link", { name: testRow.title }).first().click();
      await page
        .getByRole("button", { name: "Start the test", exact: true })
        .click();
      await expect(page).toHaveURL(/\/attempts\/[0-9a-f-]{36}$/);
      await expect(page.getByRole("timer")).toHaveText(/^\d+:\d\d(:\d\d)?$/);

      // Positions 1 to 3 right, 4 and 5 wrong, 6 skipped: correct 3, incorrect 2 and
      // skipped 1 all differ, so a page that swapped two figures would be noticed.
      const plan = [
        "right",
        "right",
        "right",
        "wrong",
        "wrong",
        "skip",
      ] as const;
      for (const [index, what] of plan.entries()) {
        if (index > 0) {
          await page
            .getByRole("button", {
              name: new RegExp(`^Question ${index + 1},`),
            })
            .click();
        }
        const n = await shownQuestion(page, world.tag);
        const answer =
          what === "right"
            ? q(n).correct
            : what === "wrong"
              ? q(n).wrong
              : null;
        if (answer) await pick(answer);
        shown.push({ n, answer });
      }

      await page
        .getByRole("button", { name: "Submit test", exact: true })
        .click();
      await page
        .getByRole("button", { name: "Submit the test", exact: true })
        .click();
      await expect(page).toHaveURL(/\/results\/[0-9a-f-]{36}$/);
      attemptId = new URL(page.url()).pathname.split("/").pop() as string;
      expect(new Set(shown.map((s) => s.n)).size).toBe(6);
    });

    const figure = (label: string) =>
      page
        .locator("dl > div")
        .filter({
          has: page.locator("dt", { hasText: new RegExp(`^${label}$`) }),
        })
        .locator("dd");

    test("the results show the score and the counts, equal to the database (AC-TEST-06)", async () => {
      await page.goto(`/results/${attemptId}`);
      await expect(page.getByRole("heading", { level: 1 })).toContainText(
        testRow.title,
      );
      await expect(page.getByText("Score").locator("..")).toContainText(
        "3 of 6",
      );
      // DEC-73: +4 for each of 3 right, -1 for each of 2 wrong, 0 for the skipped one,
      // out of 4 x 6 = 24 (every figure differs, so a swap of the two rates shows).
      await expect(
        page.getByText("Marks", { exact: true }).locator(".."),
      ).toContainText("10 out of 24");
      // Every figure differs from the others, so swapping two of them is noticed.
      await expect(figure("Correct")).toHaveText("3");
      await expect(figure("Incorrect")).toHaveText("2");
      await expect(figure("Skipped")).toHaveText("1");
      await expect(figure("Accuracy")).toHaveText("60%");

      const attempt = await latestAttempt(admin, student.id);
      expect(attempt).toMatchObject({
        id: attemptId,
        status: "submitted",
        correct_count: 3,
        incorrect_count: 2,
        skipped_count: 1,
        total_questions: 6,
      });
    });

    test("every question is reviewed with its state, difficulty, key, the student's answer and the explanation (AC-TEST-06)", async () => {
      await page.goto(`/results/${attemptId}`);
      const items = page.locator("main ol > li");
      await expect(items).toHaveCount(6);
      const states = [
        "Correct",
        "Correct",
        "Correct",
        "Incorrect",
        "Incorrect",
        "Skipped",
      ];
      for (const [index, entry] of shown.entries()) {
        const item = items.nth(index);
        const question = q(entry.n);
        await expect(item, `position ${index + 1}`).toContainText(
          `E2E ${world.tag} question ${entry.n}:`,
        );
        await expect(
          item.getByText(states[index], { exact: true }),
        ).toBeVisible();
        await expect(
          item.getByText(DIFFICULTY[entry.n % 3], { exact: true }),
        ).toBeVisible();
        // The explanation, also of the skipped question: the test is over.
        await expect(item).toContainText(`${world.marker} #${entry.n}`);
        // The key is marked on the right option and only there.
        await expect(item.getByText("(correct answer)")).toHaveCount(1);
        await expect(
          item
            .locator("li")
            .filter({ hasText: "(correct answer)" })
            .getByText(new RegExp(`^${question.correct}\\.`)),
        ).toBeVisible();
        if (entry.answer) {
          await expect(
            item.locator("li").filter({ hasText: "(your answer)" }),
          ).toContainText(new RegExp(`^${entry.answer}\\.`));
        } else {
          await expect(item.getByText("(your answer)")).toHaveCount(0);
          await expect(item.getByText("You skipped this one.")).toBeVisible();
        }
      }
      // What the page showed is what the database holds.
      const rows = await attemptRows(admin, attemptId);
      expect(rows.map((row) => row.selected_option)).toEqual(
        shown.map((s) => s.answer),
      );
      expect(rows.map((row) => row.is_correct)).toEqual([
        true,
        true,
        true,
        false,
        false,
        null,
      ]);
    });

    test("a question is bookmarked and reported from the results (AC-TEST-08)", async () => {
      await page.goto(`/results/${attemptId}`);
      await page
        .getByRole("button", { name: "Bookmark question 1", exact: true })
        .click();
      await expect(
        page.getByRole("button", {
          name: "Bookmarked question 1",
          exact: true,
        }),
      ).toHaveAttribute("aria-pressed", "true");
      expect(await bookmarkCount(admin, student.id)).toBe(1);

      await page
        .getByRole("button", { name: "Report question 4", exact: true })
        .click();
      await page
        .getByLabel("What is wrong with this question?")
        .fill("The explanation does not match the answer.");
      await page.getByRole("button", { name: "Send report" }).click();
      await expect(page.getByText("You reported this question")).toBeVisible();
      const reports = await openReports(admin, student.id);
      expect(reports).toHaveLength(1);
      expect(reports[0].question_id).toBe(q(shown[3].n).id);

      // Both survive a reload, and the bookmark is on the bookmarks page.
      await page.reload();
      await expect(
        page.getByRole("button", {
          name: "Bookmarked question 1",
          exact: true,
        }),
      ).toHaveAttribute("aria-pressed", "true");
      await page.goto("/bookmarks");
      await expect(page.locator("main")).toContainText(
        `E2E ${world.tag} question ${shown[0].n}:`,
      );
    });

    test("the dashboard shows the figures the database holds (AC-TEST-09)", async () => {
      await page.goto("/dashboard");
      // Written another way: straight from the answers the student gave.
      const rows = await attemptRows(admin, attemptId);
      const answered = rows.filter((row) => row.selected_option !== null);
      const correct = rows.filter((row) => row.is_correct === true).length;
      const incorrect = rows.filter((row) => row.is_correct === false).length;
      expect(answered).toHaveLength(5);

      const tile = (label: string) =>
        page
          .locator("dl > div")
          .filter({
            has: page.locator("dt", { hasText: new RegExp(`^${label}$`) }),
          })
          .locator("dd");
      await expect(tile("MCQs attempted")).toHaveText(String(answered.length));
      await expect(tile("Correct")).toHaveText(String(correct));
      await expect(tile("Incorrect")).toHaveText(String(incorrect));
      await expect(tile("Accuracy")).toHaveText(
        `${Math.round((correct / (correct + incorrect)) * 1000) / 10}%`,
      );

      // Overall progress: the distinct questions this student answered over every published
      // question of an active subject and chapter in the database (the real ones too).
      const everything = await admin
        .from("questions")
        .select("id, subjects!inner(is_active), chapters!inner(is_active)", {
          count: "exact",
          head: true,
        })
        .eq("status", "published")
        .eq("subjects.is_active", true)
        .eq("chapters.is_active", true);
      expect(everything.error).toBeNull();
      const published = everything.count ?? 0;
      expect(published).toBeGreaterThan(8);
      const distinctAnswered = new Set(
        rows
          .filter((row) => row.selected_option !== null)
          .map((row) => row.question_id),
      ).size;
      const percent = Math.round((distinctAnswered / published) * 1000) / 10;
      const overall = page
        .locator("div")
        .filter({
          has: page.getByRole("heading", { name: "Overall progress" }),
        })
        .last();
      await expect(overall).toContainText(`${percent}%`);
      await expect(overall).toContainText(
        `(${distinctAnswered} of ${published} questions answered at least once)`,
      );
      await expect(
        page.getByRole("progressbar", { name: "Overall progress" }),
      ).toHaveAttribute("aria-valuenow", String(Math.floor(percent)));

      // Progress in the world's subject: five distinct questions answered of the eight
      // published ones (six in chapter A, two in chapter B; the draft does not count).
      const subject = page
        .getByRole("region", { name: "Subjects", exact: true })
        .getByRole("listitem")
        .filter({ hasText: world.subjectName });
      await expect(subject).toContainText("62.5%");
      await expect(subject).toContainText("(5 of 8)");
      await expect(
        page.getByRole("progressbar", {
          name: `${world.subjectName} progress`,
        }),
      ).toHaveAttribute("aria-valuenow", "62");

      // The test is listed with its score and a link to the result.
      const recent = page.getByRole("region", { name: "Recent tests" });
      await expect(recent).toContainText(testRow.title);
      await expect(recent).toContainText("3 of 6 correct (60% accuracy)");
      // DEC-73: the same attempt as 10 of 24 marks (3 right, 2 wrong).
      await expect(recent).toContainText("10 of 24 marks");
      await expect(
        recent.getByRole("link", { name: "Result" }),
      ).toHaveAttribute("href", `/results/${attemptId}`);
      // The history names the session, and the bookmark is counted.
      await expect(
        page.getByRole("region", { name: "Performance history" }),
      ).toContainText(testRow.title);
      await expect(
        page.getByRole("region", { name: "Bookmarks" }),
      ).toContainText("1 saved question");
    });

    test("another student gets no page for these results", async ({
      browser,
    }) => {
      const other = await createUser(admin);
      try {
        const session = await openSession(browser, other);
        const response = await session.page.goto(`/results/${attemptId}`);
        expect(response?.status()).toBe(404);
        await session.context.close();
      } finally {
        await deleteUser(admin, other.id);
      }
    });
  });
});
