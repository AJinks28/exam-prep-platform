import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { adminClient, type Admin } from "./helpers/admin";
import { openSession } from "./helpers/app";
import { runAll } from "./helpers/cleanup";
import { attemptRows, latestAttempt } from "./helpers/db";
import { createUser, deleteUser, type TestUser } from "./helpers/users";
import { createWorld, deleteWorld, type World } from "./helpers/world";

// A student's own test (item 5 of the client's revision list, DEC-82): the form on the
// Tests page makes a test of 125 questions from the chosen scope and starts it; it is the
// student's alone, taken once, and five can be made in any 24 hours.
//
// The world's subject has chapter A with 131 published questions (6 from the helper and
// 125 added here in one insert) and chapter B with 3. One student makes tests; a second
// student and an admin look for them. The tests run in order and share fixtures: run the
// whole file, not one test of it.
const PATTERN = { questions: 125, minutes: 180 };
const LIMIT = 5;

test.describe("a student's own test", () => {
  let admin: Admin;
  let world: World;
  let chapterB: { id: string; name: string };
  let student: TestUser;
  let other: TestUser;
  let adminUser: TestUser;
  let context: BrowserContext;
  let page: Page;
  let ownTestId: string;

  const ownTests = async (userId: string) => {
    const { data, error } = await admin
      .from("tests")
      .select(
        "id, title, test_type, question_count, duration_minutes, owner_id",
      )
      .eq("owner_id", userId)
      .order("created_at");
    if (error) throw new Error("reading the own tests");
    return data;
  };
  const section = () => page.locator('section[aria-labelledby="own-test"]');
  const makeButton = () =>
    section().getByRole("button", {
      name: "Make the test and start it",
      exact: true,
    });

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(240_000);
    admin = adminClient();
    world = await createWorld(admin, 6);

    const extra = Array.from({ length: 125 }, (_, index) => ({
      subject_id: world.subjectId,
      chapter_id: world.chapterId,
      stem: `E2E ${world.tag} bulk item ${index + 1}`,
      options: ["A", "B", "C", "D"].map((key) => ({
        key,
        text: `Option ${key}`,
      })),
      difficulty: "medium" as const,
      status: "published" as const,
    }));
    const added = await admin.from("questions").insert(extra).select("id");
    if (added.error) throw new Error("creating the bulk questions");
    const keys = await admin.from("question_solutions").insert(
      added.data.map((question) => ({
        question_id: question.id,
        correct_option: "A",
        explanation: `${world.marker} bulk`,
      })),
    );
    if (keys.error) throw new Error("creating the bulk answer keys");

    const name = `Chapter B ${world.tag}`;
    const chapter = await admin
      .from("chapters")
      .insert({ subject_id: world.subjectId, name, display_order: 2 })
      .select("id")
      .single();
    if (chapter.error) throw new Error("creating chapter B");
    chapterB = { id: chapter.data.id, name };
    const small = await admin
      .from("questions")
      .insert(
        [1, 2, 3].map((n) => ({
          subject_id: world.subjectId,
          chapter_id: chapterB.id,
          stem: `E2E ${world.tag} chapB item ${n}`,
          options: ["A", "B"].map((key) => ({ key, text: `Option ${key}` })),
          difficulty: "easy" as const,
          status: "published" as const,
        })),
      )
      .select("id");
    if (small.error) throw new Error("creating the chapter B questions");
    const smallKeys = await admin.from("question_solutions").insert(
      small.data.map((question) => ({
        question_id: question.id,
        correct_option: "A",
        explanation: `${world.marker} chapB`,
      })),
    );
    if (smallKeys.error) throw new Error("creating the chapter B keys");

    student = await createUser(admin);
    other = await createUser(admin, { label: "other" });
    adminUser = await createUser(admin, { role: "admin" });
    ({ context, page } = await openSession(browser, student));
  });

  test.afterAll(async () => {
    test.setTimeout(240_000);
    await runAll([
      async () => {
        await context?.close();
      },
      // The users first: their own tests go with them, and their attempts hold the
      // world's questions.
      async () => {
        if (student) await deleteUser(admin, student.id);
      },
      async () => {
        if (other) await deleteUser(admin, other.id);
      },
      async () => {
        if (adminUser) await deleteUser(admin, adminUser.id);
      },
      async () => {
        if (world) await deleteWorld(admin, world.subjectId);
      },
    ]);
  });

  test("too few questions: the refusal says how many match, and nothing is made", async () => {
    await page.goto("/tests");
    await expect(
      section().getByRole("heading", { name: "Make Your Own Test" }),
    ).toBeVisible();
    await expect(section()).toContainText(
      `You can make ${LIMIT} more of your own tests now`,
    );

    await section().getByLabel("Subject").selectOption(world.subjectId);
    await section().getByLabel("Chapter").selectOption(chapterB.id);
    await makeButton().click();
    await expect(section().getByRole("alert")).toContainText(
      `Only 3 questions match these choices, and a test needs ${PATTERN.questions}.`,
    );
    await expect(page).toHaveURL(/\/tests$/);
    // The choices are kept, and no test was made or counted.
    await expect(section().getByLabel("Chapter")).toHaveValue(chapterB.id);
    expect(await ownTests(student.id)).toHaveLength(0);
  });

  test("a test of the chosen subject is made and started: 125 of its questions, the student's own", async () => {
    await page.goto("/tests");
    await section().getByLabel("Subject").selectOption(world.subjectId);
    await makeButton().click();
    await expect(page).toHaveURL(/\/attempts\/[0-9a-f-]{36}$/, {
      timeout: 30_000,
    });
    await expect(page.getByRole("timer")).toBeVisible();

    const made = await ownTests(student.id);
    expect(made).toHaveLength(1);
    expect(made[0]).toMatchObject({
      title: `My test: ${world.subjectName}`,
      test_type: "subject",
      question_count: PATTERN.questions,
      duration_minutes: PATTERN.minutes,
      owner_id: student.id,
    });
    ownTestId = made[0].id;

    const attempt = await latestAttempt(admin, student.id);
    if (!attempt) throw new Error("the own test attempt was not stored");
    expect(attempt.total_questions).toBe(PATTERN.questions);
    const rows = await attemptRows(admin, attempt.id);
    expect(rows).toHaveLength(PATTERN.questions);
    const { data: inSubject, error } = await admin
      .from("questions")
      .select("id")
      .eq("subject_id", world.subjectId);
    if (error) throw new Error("reading the subject's questions");
    const ids = new Set(inSubject.map((question) => question.id));
    expect(rows.every((row) => ids.has(row.question_id))).toBe(true);
  });

  test("while it runs another cannot be made; once handed in it is counted, not listed, and cannot be started again", async () => {
    // One test at a time: the refusal points at the running test.
    await page.goto("/tests");
    await expect(page.getByText("You have a test in progress")).toBeVisible();
    await section().getByLabel("Subject").selectOption(world.subjectId);
    await makeButton().click();
    await expect(section().getByRole("alert")).toContainText(
      "You already have a test in progress.",
    );
    expect(await ownTests(student.id)).toHaveLength(1);

    // Hand it in.
    await page.getByRole("link", { name: "Resume" }).click();
    await expect(page).toHaveURL(/\/attempts\/[0-9a-f-]{36}$/);
    await page
      .getByRole("button", { name: "Submit test", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Submit the test", exact: true })
      .click();
    await expect(page).toHaveURL(/\/results\/[0-9a-f-]{36}$/);
    await expect(page.locator("main")).toContainText(
      `out of ${4 * PATTERN.questions}`,
    );

    await page.goto("/tests");
    await expect(section()).toContainText(
      `You can make ${LIMIT - 1} more of your own tests now`,
    );
    // It is in the recent tests by its title, and in no list of tests to start.
    await expect(
      page.locator('section[aria-labelledby="recent"]'),
    ).toContainText(`My test: ${world.subjectName}`);
    await expect(
      page.locator("main ul.space-y-3 > li", {
        hasText: `My test: ${world.subjectName}`,
      }),
    ).toHaveCount(0);

    // Its own page does not exist: for the owner, who has taken it, or anyone else.
    const response = await page.goto(`/tests/${ownTestId}`);
    expect(response?.status()).toBe(404);
  });

  test("another student and the admin's list do not see it", async ({
    browser,
  }) => {
    const stranger = await openSession(browser, other);
    try {
      const response = await stranger.page.goto(`/tests/${ownTestId}`);
      expect(response?.status()).toBe(404);
      await stranger.page.goto("/tests");
      await expect(stranger.page.locator("main")).not.toContainText(
        `My test: ${world.subjectName}`,
      );
      // The other student has their own five.
      await expect(
        stranger.page.locator('section[aria-labelledby="own-test"]'),
      ).toContainText(`You can make ${LIMIT} more of your own tests now`);
    } finally {
      await stranger.context.close();
    }

    const console_ = await openSession(browser, adminUser);
    try {
      await console_.page.goto("/admin/tests");
      await expect(console_.page.locator("main")).not.toContainText(
        `My test: ${world.subjectName}`,
      );
      const response = await console_.page.goto(`/admin/tests/${ownTestId}`);
      expect(response?.status()).toBe(404);
      await console_.page.goto("/admin");
      await expect(console_.page.locator("main")).not.toContainText(
        `My test: ${world.subjectName}`,
      );
    } finally {
      await console_.context.close();
    }
  });

  test("the fifth test of 24 hours is the last: the page says so and the server refuses a sixth", async () => {
    // Four more own tests, stored directly: with the one above that is five.
    const rows = Array.from({ length: LIMIT - 1 }, (_, index) => ({
      title: `My test: filler ${index + 1}`,
      test_type: "mock" as const,
      duration_minutes: PATTERN.minutes,
      question_count: PATTERN.questions,
      is_published: true,
      owner_id: student.id,
      created_by: student.id,
    }));
    const filled = await admin.from("tests").insert(rows);
    if (filled.error) throw new Error("creating the filler tests");

    await page.goto("/tests");
    await expect(section()).toContainText(
      `You have made ${LIMIT} tests of your own in the last 24 hours.`,
    );
    await expect(makeButton()).toBeDisabled();

    // One of them turns a day old: a place is free again, and the sixth request the
    // server gets after it is used is refused by the database, not only by the button.
    const first = (await ownTests(student.id))[0];
    const aged = await admin
      .from("tests")
      .update({
        created_at: new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString(),
      })
      .eq("id", first.id);
    if (aged.error) throw new Error("ageing a test");
    await page.goto("/tests");
    await expect(section()).toContainText(
      "You can make 1 more of your own test now",
    );
    const stale = await context.newPage();
    try {
      await stale.goto("/tests");
      // The first page uses the free place...
      await section().getByLabel("Subject").selectOption(world.subjectId);
      await makeButton().click();
      await expect(page).toHaveURL(/\/attempts\/[0-9a-f-]{36}$/, {
        timeout: 30_000,
      });
      const attempt = await latestAttempt(admin, student.id);
      if (!attempt) throw new Error("the last own test was not started");
      const closed = await admin
        .from("attempts")
        .update({ status: "submitted", submitted_at: new Date().toISOString() })
        .eq("id", attempt.id);
      if (closed.error) throw new Error("closing the attempt");

      // ...and the page that was opened before still shows an enabled button.
      const staleSection = stale.locator('section[aria-labelledby="own-test"]');
      await staleSection.getByLabel("Subject").selectOption(world.subjectId);
      await staleSection
        .getByRole("button", {
          name: "Make the test and start it",
          exact: true,
        })
        .click();
      await expect(staleSection.getByRole("alert")).toContainText(
        `You have made ${LIMIT} tests of your own in the last 24 hours.`,
      );
      await expect(stale).toHaveURL(/\/tests$/);
    } finally {
      await stale.close();
    }
    expect(await ownTests(student.id)).toHaveLength(LIMIT + 1);
  });
});
