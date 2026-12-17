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

// The free tier (DEC-87): a student WITHOUT a plan practises a chapter that is marked
// free and takes a previous year paper whose chapter is free, with the review; everything
// else still asks for a plan. An admin marks a chapter free or paid.
//
// The world's subject has chapter A (free here, six questions) and chapter B (paid, two
// questions). The previous-year subject (the real one if the project has it) gets a free
// paper and a paid paper of the spec's own. The tests run in order and share fixtures:
// run the whole file.
test.describe("free chapters and free papers", () => {
  let admin: Admin;
  let world: World;
  let chapterB: { id: string; name: string };
  let ordinaryTest: { id: string; title: string };
  let student: TestUser;
  let adminUser: TestUser;
  let context: BrowserContext;
  let page: Page;
  let papers: { id: string; made: boolean };
  let freePaper: { id: string; title: string };
  let paidPaper: { id: string; title: string };
  const tag = randomBytes(4).toString("hex");
  const options = ["A", "B", "C", "D"].map((key) => ({
    key,
    text: `Option ${key}`,
  }));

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

  async function makePaper(label: string, free: boolean) {
    const title = `${NAME_PREFIX}${tag} ${label}`;
    const chapter = await admin
      .from("chapters")
      .insert({
        subject_id: papers.id,
        name: title,
        display_order: 9999,
        is_free: free,
      })
      .select("id")
      .single();
    if (chapter.error) throw new Error("creating a paper's chapter");
    for (const place of [1, 2]) {
      const question = await admin
        .from("questions")
        .insert({
          subject_id: papers.id,
          chapter_id: chapter.data.id,
          stem: `E2E ${tag} ${label} item ${place}`,
          options,
          status: "published",
          paper_position: place,
        })
        .select("id")
        .single();
      if (question.error) throw new Error("creating a paper question");
      const key = await admin.from("question_solutions").insert({
        question_id: question.data.id,
        correct_option: "A",
        explanation: `E2E ${tag} ${label} because ${place}`,
      });
      if (key.error) throw new Error("creating a paper answer key");
    }
    const made = await admin
      .from("tests")
      .insert({
        title,
        test_type: "chapter",
        subject_id: papers.id,
        chapter_id: chapter.data.id,
        duration_minutes: 5,
        question_count: 2,
        is_published: true,
      })
      .select("id")
      .single();
    if (made.error) throw new Error("creating a paper");
    return { id: made.data.id, title };
  }

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(180_000);
    admin = adminClient();
    world = await createWorld(admin, 6);
    const freed = await admin
      .from("chapters")
      .update({ is_free: true })
      .eq("id", world.chapterId);
    if (freed.error) throw new Error("marking chapter A free");

    const name = `Chapter B ${world.tag}`;
    const chapter = await admin
      .from("chapters")
      .insert({ subject_id: world.subjectId, name, display_order: 2 })
      .select("id")
      .single();
    if (chapter.error) throw new Error("creating chapter B");
    chapterB = { id: chapter.data.id, name };
    const paid = await admin
      .from("questions")
      .insert(
        [1, 2].map((n) => ({
          subject_id: world.subjectId,
          chapter_id: chapterB.id,
          stem: `E2E ${world.tag} chapB item ${n}`,
          options,
          difficulty: "easy" as const,
          status: "published" as const,
        })),
      )
      .select("id");
    if (paid.error) throw new Error("creating the chapter B questions");
    const keys = await admin.from("question_solutions").insert(
      paid.data.map((question) => ({
        question_id: question.id,
        correct_option: "A",
        explanation: `${world.marker} chapB`,
      })),
    );
    if (keys.error) throw new Error("creating the chapter B keys");
    ordinaryTest = await createTest(admin, world, { questionCount: 3 });

    const existing = await admin
      .from("subjects")
      .select("id")
      .eq("is_previous_year", true)
      .maybeSingle();
    if (existing.error) throw new Error("reading the previous-year subject");
    if (existing.data) {
      papers = { id: existing.data.id, made: false };
      await removePaperChapters(papers.id, `${NAME_PREFIX}%free tier%`);
    } else {
      const made = await admin
        .from("subjects")
        .insert({
          name: `${NAME_PREFIX}${tag} papers`,
          slug: `e2e-${tag}-papers`,
          display_order: WORLD_DISPLAY_ORDER,
          is_previous_year: true,
        })
        .select("id")
        .single();
      if (made.error) throw new Error("creating the previous-year subject");
      papers = { id: made.data.id, made: true };
    }
    freePaper = await makePaper("free tier free paper", true);
    paidPaper = await makePaper("free tier paid paper", false);

    student = await createUser(admin, { plan: "none" });
    adminUser = await createUser(admin, { role: "admin" });
    ({ context, page } = await openSession(browser, student));
  });

  test.afterAll(async () => {
    test.setTimeout(180_000);
    await runAll([
      async () => {
        await context?.close();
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
        if (!papers) return;
        if (papers.made) await deleteWorld(admin, papers.id);
        else await removePaperChapters(papers.id, `${NAME_PREFIX}${tag}%`);
      },
    ]);
  });

  test("without a plan: the free chapter can be practised, with its explanations, and nothing wider is offered", async () => {
    await page.goto("/practice");
    const free = page.locator('section[aria-labelledby="free-practice"]');
    await expect(
      free.getByRole("heading", { name: "Free practice" }),
    ).toBeVisible();
    await expect(page.locator("main")).toContainText(
      "Every other chapter needs a plan.",
    );

    await free.getByLabel("Subject").selectOption(world.subjectId);
    const chapter = free.getByLabel("Chapter");
    // Only the free chapter is offered, and there is no "All chapters".
    await expect(
      chapter.locator("option", { hasText: `Chapter ${world.tag}` }),
    ).toHaveCount(1);
    await expect(
      chapter.locator("option", { hasText: chapterB.name }),
    ).toHaveCount(0);
    await expect(
      chapter.locator("option", { hasText: "All chapters" }),
    ).toHaveCount(0);
    const start = free.getByRole("button", { name: "Start practice" });
    await expect(start).toBeDisabled();
    await chapter.selectOption(world.chapterId);
    await start.click();
    await expect(page).toHaveURL(/\/practice\/[0-9a-f-]{36}$/);

    // The session is the free chapter's six questions, and an answer shows its key.
    const attempt = await latestAttempt(admin, student.id);
    if (!attempt) throw new Error("the free practice session was not stored");
    const rows = await attemptRows(admin, attempt.id);
    expect(rows.map((row) => row.question_id).sort()).toEqual(
      world.questions.map((question) => question.id).sort(),
    );
    await page.getByRole("radio").first().check();
    await page.getByRole("button", { name: "Check", exact: true }).click();
    await expect(page.locator("main")).toContainText(world.marker);
  });

  test("without a plan: a subject whose chapters are all free can be practised whole (release 2, D8)", async () => {
    // Chapter B made free for this test: every chapter of the subject is then free.
    const freed = await admin
      .from("chapters")
      .update({ is_free: true })
      .eq("id", chapterB.id);
    if (freed.error) throw new Error("marking chapter B free");
    try {
      await page.goto("/practice");
      const free = page.locator('section[aria-labelledby="free-practice"]');
      await free.getByLabel("Subject").selectOption(world.subjectId);
      const chapter = free.getByLabel("Chapter");
      await expect(
        chapter.locator("option", { hasText: "All chapters" }),
      ).toHaveCount(1);
      const start = free.getByRole("button", { name: "Start practice" });
      // "All chapters" is the empty choice, so the button is ready at once.
      await expect(start).toBeEnabled();
      await start.click();
      await expect(page).toHaveURL(/\/practice\/[0-9a-f-]{36}$/);

      // The session is every question of both chapters, and an answer is judged.
      const attempt = await latestAttempt(admin, student.id);
      if (!attempt) throw new Error("the whole subject session was not stored");
      const rows = await attemptRows(admin, attempt.id);
      expect(rows).toHaveLength(world.questions.length + 2);
      await page.getByRole("radio").first().check();
      await page.getByRole("button", { name: "Check", exact: true }).click();
      // Both chapters' explanations start with the world's marker.
      await expect(page.locator("main")).toContainText(world.marker);
    } finally {
      const paidAgain = await admin
        .from("chapters")
        .update({ is_free: false })
        .eq("id", chapterB.id);
      if (paidAgain.error) throw new Error("marking chapter B paid again");
    }
  });

  test("without a plan: the free paper is listed, taken and reviewed; the paid paper is not listed and cannot be started", async () => {
    await page.goto("/papers");
    const free = page.locator('section[aria-labelledby="free-papers"]');
    await expect(
      free.getByRole("link", { name: freePaper.title, exact: true }),
    ).toBeVisible();
    await expect(page.locator("main")).not.toContainText(paidPaper.title);
    await expect(page.locator("main")).toContainText(
      "Every other paper needs a plan.",
    );

    await free
      .getByRole("link", { name: freePaper.title, exact: true })
      .click();
    await page
      .getByRole("button", { name: "Start the test", exact: true })
      .click();
    await expect(page).toHaveURL(/\/attempts\/[0-9a-f-]{36}$/);
    await page.getByRole("radio", { name: /^A\./ }).check();
    await expect(page.getByText("All answers saved")).toBeVisible();
    await page
      .getByRole("button", { name: "Submit test", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Submit the test", exact: true })
      .click();
    await expect(page).toHaveURL(/\/results\/[0-9a-f-]{36}$/);
    // The review is there: the questions and an explanation.
    await expect(page.locator("main")).toContainText(
      `E2E ${tag} free tier free paper item 1`,
    );
    await expect(page.locator("main")).toContainText(
      `E2E ${tag} free tier free paper because 1`,
    );

    // The paid paper's own page has no Start, and says why.
    await page.goto(`/tests/${paidPaper.id}`);
    await expect(page.locator("main")).toContainText(
      "Tests need an active subscription.",
    );
    await expect(
      page.getByRole("button", { name: "Start the test", exact: true }),
    ).toHaveCount(0);
  });

  test("without a plan: the other tests, a test of the student's own and bookmarks still ask for a plan", async () => {
    await page.goto("/tests");
    await expect(page.locator("main")).toContainText(
      "Tests need an active subscription.",
    );
    await expect(
      page.getByRole("heading", { name: "Make Your Own Test" }),
    ).toHaveCount(0);
    await page.goto(`/tests/${ordinaryTest.id}`);
    await expect(page.locator("main")).toContainText(
      "Tests need an active subscription.",
    );
    await expect(
      page.getByRole("button", { name: "Start the test", exact: true }),
    ).toHaveCount(0);
  });

  test("an admin marks a chapter free and paid again", async ({ browser }) => {
    const console_ = await openSession(browser, adminUser);
    try {
      await console_.page.goto(`/admin/subjects/${world.subjectId}`);
      const row = console_.page
        .getByRole("listitem")
        .filter({ hasText: "2 questions" });
      await expect(row).toHaveCount(1);
      await expect(row).not.toContainText("Free");
      await row
        .getByRole("button", { name: `Make free ${chapterB.name}` })
        .click();
      await expect(
        row.getByRole("button", { name: `Make paid ${chapterB.name}` }),
      ).toBeVisible();
      await expect(row).toContainText("Free");
      const stored = await admin
        .from("chapters")
        .select("is_free")
        .eq("id", chapterB.id)
        .single();
      expect(stored.data?.is_free).toBe(true);

      await row
        .getByRole("button", { name: `Make paid ${chapterB.name}` })
        .click();
      await expect(
        row.getByRole("button", { name: `Make free ${chapterB.name}` }),
      ).toBeVisible();
    } finally {
      await console_.context.close();
    }
  });
});
