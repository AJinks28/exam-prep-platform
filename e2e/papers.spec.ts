import { randomBytes } from "node:crypto";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { adminClient, NAME_PREFIX, type Admin } from "./helpers/admin";
import { openSession } from "./helpers/app";
import { runAll } from "./helpers/cleanup";
import { attemptRows, latestAttempt } from "./helpers/db";
import { createUser, deleteUser, type TestUser } from "./helpers/users";
import {
  createTest,
  createWorld,
  deleteWorld,
  WORLD_DISPLAY_ORDER,
  type World,
} from "./helpers/world";

// Previous year papers (item 3 of the client's revision list, DEC-81). A paper is a
// chapter test on a chapter of the one previous-year subject: its own questions in the
// paper's order, its own length and time, no difficulty. Its questions are not offered
// for practice, and the subject is not a subject to study.
//
// The project may already hold the real previous-year subject (there can be only one):
// the spec's paper is then a chapter of it, removed at the end; otherwise the spec makes
// the subject and removes it. Leftovers of a crashed run (chapters called "E2E ...") are
// removed first. The tests run in order and share fixtures: run the whole file.
const PAPER_SIZE = 4;

test.describe("previous year papers", () => {
  let admin: Admin;
  let student: TestUser;
  let adminUser: TestUser;
  let world: World;
  let ordinaryTest: { id: string; title: string };
  let context: BrowserContext;
  let page: Page;
  let adminContext: BrowserContext;
  let adminPage: Page;
  let subject: { id: string; name: string; made: boolean };
  let chapterId: string;
  let paper: { id: string; title: string };
  const tag = randomBytes(4).toString("hex");
  // In the order they are stored, which is not the paper's: the place decides.
  const places = [3, 1, 4, 2];
  const questions: { id: string; stem: string; place: number }[] = [];

  const stemOf = (place: number) => `E2E ${tag} paper item ${place}`;

  async function removePaperChapters(subjectId: string, like: string) {
    const { data: chapters } = await admin
      .from("chapters")
      .select("id")
      .eq("subject_id", subjectId)
      .like("name", like);
    for (const chapter of chapters ?? []) {
      await admin.from("tests").delete().eq("chapter_id", chapter.id);
      await admin.from("questions").delete().eq("chapter_id", chapter.id);
      await admin.from("chapters").delete().eq("id", chapter.id);
    }
  }

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(180_000);
    admin = adminClient();

    const existing = await admin
      .from("subjects")
      .select("id, name")
      .eq("is_previous_year", true)
      .maybeSingle();
    if (existing.error) throw new Error("reading the previous-year subject");
    if (existing.data) {
      subject = { ...existing.data, made: false };
      await removePaperChapters(subject.id, `${NAME_PREFIX}%`);
    } else {
      const name = `${NAME_PREFIX}${tag} papers`;
      const made = await admin
        .from("subjects")
        .insert({
          name,
          slug: `e2e-${tag}-papers`,
          display_order: WORLD_DISPLAY_ORDER,
          is_previous_year: true,
        })
        .select("id")
        .single();
      if (made.error) throw new Error("creating the previous-year subject");
      subject = { id: made.data.id, name, made: true };
    }

    const title = `${NAME_PREFIX}${tag} GPAT 2099`;
    const chapter = await admin
      .from("chapters")
      .insert({ subject_id: subject.id, name: title, display_order: 9999 })
      .select("id")
      .single();
    if (chapter.error) throw new Error("creating the paper's chapter");
    chapterId = chapter.data.id;

    for (const place of places) {
      const question = await admin
        .from("questions")
        .insert({
          subject_id: subject.id,
          chapter_id: chapterId,
          stem: stemOf(place),
          options: ["A", "B", "C", "D"].map((key) => ({
            key,
            text: `Option ${key}`,
          })),
          status: "published",
          paper_position: place,
        })
        .select("id")
        .single();
      if (question.error) throw new Error("creating a paper question");
      const solution = await admin.from("question_solutions").insert({
        question_id: question.data.id,
        correct_option: "A",
        explanation: `E2E ${tag} because ${place}`,
      });
      if (solution.error) throw new Error("creating a paper answer key");
      questions.push({ id: question.data.id, stem: stemOf(place), place });
    }

    const made = await admin
      .from("tests")
      .insert({
        title,
        test_type: "chapter",
        subject_id: subject.id,
        chapter_id: chapterId,
        duration_minutes: 6,
        question_count: PAPER_SIZE,
        is_published: true,
      })
      .select("id")
      .single();
    if (made.error) throw new Error("creating the paper");
    paper = { id: made.data.id, title };

    world = await createWorld(admin, 3);
    ordinaryTest = await createTest(admin, world, { questionCount: 3 });
    student = await createUser(admin);
    adminUser = await createUser(admin, { role: "admin" });
    ({ context, page } = await openSession(browser, student));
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
      async () => {
        if (student) await deleteUser(admin, student.id);
      },
      async () => {
        if (adminUser) await deleteUser(admin, adminUser.id);
      },
      async () => {
        if (world) await deleteWorld(admin, world.subjectId);
      },
      async () => {
        if (!subject) return;
        if (subject.made) await deleteWorld(admin, subject.id);
        else await removePaperChapters(subject.id, `${NAME_PREFIX}${tag}%`);
      },
    ]);
  });

  test("the papers have a page of their own, reached from the menu, apart from the other tests", async () => {
    await page.goto("/tests");
    await page
      .getByRole("navigation", { name: "Student" })
      .getByRole("link", { name: "Previous Year Papers" })
      .click();
    await expect(page).toHaveURL(/\/papers$/);
    await expect(
      page.getByRole("heading", { name: "Previous Year Papers", level: 1 }),
    ).toBeVisible();

    const card = page
      .locator("main")
      .getByRole("listitem")
      .filter({ hasText: paper.title });
    await expect(card).toHaveCount(1);
    // A tile is the paper's name and nothing else (DEC-86): every tile here is a paper,
    // and the length and time are on the paper's own page.
    await expect(card).not.toContainText("Previous year paper");
    await expect(card).not.toContainText("min");
    await expect(card).not.toContainText("questions");
    // The whole tile is the link to the paper's page, named by the paper. It is square,
    // and "Start" shows when the pointer is over it.
    const tile = card.getByRole("link", { name: paper.title, exact: true });
    await expect(tile).toHaveAttribute("href", `/tests/${paper.id}`);
    const box = await tile.boundingBox();
    if (!box) throw new Error("the tile is not on the page");
    expect(Math.abs(box.width - box.height)).toBeLessThanOrEqual(1);
    const start = tile.getByText("Start", { exact: true });
    await expect(start).toHaveCSS("opacity", "0");
    await tile.hover();
    await expect(start).toHaveCSS("opacity", "1");
    // An ordinary test is not on this page.
    await expect(card).not.toContainText("Chapter test");
    await expect(page.locator("main")).not.toContainText(ordinaryTest.title);

    // The Tests page has the ordinary test and not the paper.
    await page.goto("/tests");
    await expect(
      page
        .locator("main")
        .getByRole("listitem")
        .filter({ hasText: ordinaryTest.title }),
    ).toHaveCount(1);
    await expect(
      page
        .locator("main")
        .getByRole("listitem")
        .filter({ hasText: paper.title }),
    ).toHaveCount(0);
  });

  test("a paper starts with its own questions in the paper's order, and is marked by the GPAT rule", async () => {
    await page.goto(`/tests/${paper.id}`);
    await expect(page.locator("main")).toContainText("Previous year paper");
    await expect(page.locator("main")).toContainText(
      `Out of ${4 * PAPER_SIZE}`,
    );
    await page
      .getByRole("button", { name: "Start the test", exact: true })
      .click();
    await expect(page).toHaveURL(/\/attempts\/[0-9a-f-]{36}$/);

    // The stored attempt: the four questions by their place, whatever order they were
    // stored in, and nothing drawn at random.
    const attempt = await latestAttempt(admin, student.id);
    if (!attempt) throw new Error("the paper attempt was not stored");
    const rows = await attemptRows(admin, attempt.id);
    const byPlace = [...questions].sort((a, b) => a.place - b.place);
    expect(rows.map((row) => row.question_id)).toEqual(
      byPlace.map((question) => question.id),
    );
    expect(attempt.total_questions).toBe(PAPER_SIZE);
    // The first question on the page is the paper's first.
    await expect(page.locator("main")).toContainText(stemOf(1));

    // One right answer (A is the key), the rest skipped: 4 marks of 16.
    await page.getByRole("radio", { name: /^A\./ }).check();
    await expect(page.getByText("All answers saved")).toBeVisible();
    await page
      .getByRole("button", { name: "Submit test", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Submit the test", exact: true })
      .click();
    await expect(page).toHaveURL(/\/results\/[0-9a-f-]{36}$/);
    await expect(page.locator("main")).toContainText(
      `4 out of ${4 * PAPER_SIZE}`,
    );
    // The review lists the paper's questions, and none carries a difficulty.
    for (const question of questions) {
      await expect(page.locator("main")).toContainText(question.stem);
    }
    await expect(page.locator("main")).not.toContainText(
      /\b(easy|medium|hard)\b/i,
    );
  });

  test("the previous-year subject is not offered for practice or shown as a subject to study", async () => {
    await page.goto("/practice");
    const subjectSelect = page.getByLabel("Subject");
    await expect(subjectSelect).toBeVisible();
    // The control: the ordinary subject is offered.
    await expect(
      subjectSelect.locator("option", { hasText: world.subjectName }),
    ).toHaveCount(1);
    await expect(
      subjectSelect.locator("option", { hasText: subject.name }),
    ).toHaveCount(0);
    await expect(page.locator("option", { hasText: paper.title })).toHaveCount(
      0,
    );

    await page.goto("/");
    await expect(page.locator("main")).toContainText(world.subjectName);
    await expect(page.locator("main")).not.toContainText(subject.name);
  });

  test("an admin sees a paper as a paper, cannot edit its shape, and edits a question without a difficulty", async () => {
    await adminPage.goto("/admin/tests");
    const card = adminPage
      .getByRole("listitem")
      .filter({ hasText: paper.title });
    await expect(card).toHaveCount(1);
    await expect(card).toContainText("Previous year paper");

    // The paper's own page explains instead of offering the form, which would reset the
    // paper to 125 questions and 180 minutes.
    await adminPage.goto(`/admin/tests/${paper.id}`);
    await expect(adminPage.locator("main")).toContainText(
      `This is a previous year paper: ${PAPER_SIZE} questions`,
    );
    await expect(
      adminPage.getByRole("button", { name: "Save changes" }),
    ).toHaveCount(0);
    // The control: an ordinary test has the form.
    await adminPage.goto(`/admin/tests/${ordinaryTest.id}`);
    await expect(
      adminPage.getByRole("button", { name: "Save changes" }),
    ).toBeVisible();
    // The test form does not offer the previous-year subject.
    await expect(
      adminPage.locator("option", { hasText: subject.name }),
    ).toHaveCount(0);

    // A question of the paper: no difficulty field, and a corrected text is saved with
    // its place and its missing difficulty kept.
    const first = questions.find((question) => question.place === 1)!;
    await adminPage.goto(`/admin/questions/${first.id}`);
    await expect(adminPage.locator("main")).toContainText(
      "A question of a previous year paper has no difficulty.",
    );
    await expect(adminPage.getByLabel("Difficulty")).toHaveCount(0);
    const corrected = `${first.stem} corrected`;
    await adminPage.getByLabel("Question", { exact: true }).fill(corrected);
    await adminPage.getByRole("button", { name: "Save changes" }).click();
    await expect
      .poll(async () => {
        const { data } = await admin
          .from("questions")
          .select("stem, difficulty, paper_position")
          .eq("id", first.id)
          .single();
        return data;
      })
      .toEqual({ stem: corrected, difficulty: null, paper_position: 1 });

    // The question list says so in words.
    await adminPage.goto(
      `/admin/questions?q=${encodeURIComponent(`E2E ${tag} paper item 2`)}`,
    );
    await expect(adminPage.locator("main")).toContainText("No difficulty");
  });
});
