import { runAll } from "./helpers/cleanup";
import { expect, test, type Page } from "@playwright/test";
import { adminClient, NAME_PREFIX, type Admin } from "./helpers/admin";
import { openSession } from "./helpers/app";
import { createUser, deleteUser, type TestUser } from "./helpers/users";
import { createWorld, deleteWorld, type World } from "./helpers/world";

// The admin content screens: subjects and chapters (AC-ADM-01), the question form
// (AC-ADM-02), test creation with the matching-question count (AC-ADM-05) and question
// reports (W3-04). Before W5-02 these were checked by hand in Weeks 2 and 3 only.
// One admin session, one world (a subject of our own with 4 published questions: 1 easy,
// 2 medium, 1 hard, so the counts are exact whatever else is in the database). Every row
// the pages make is named after the world's tag, so the clean-up finds it.
// The tests run in order and share fixtures: run the whole file, not one test of it.
test.describe("admin content", () => {
  let admin: Admin;
  let adminUser: TestUser;
  let reporter: TestUser;
  let world: World;
  let page: Page;
  let closeSession: () => Promise<void>;

  test.beforeAll(async ({ browser }) => {
    admin = adminClient();
    adminUser = await createUser(admin, { role: "admin" });
    reporter = await createUser(admin, {
      plan: "none",
      label: `reporter-${Math.random().toString(16).slice(2, 8)}`,
    });
    world = await createWorld(admin, 4);
    const session = await openSession(browser, adminUser);
    page = session.page;
    closeSession = async () => void (await session.context.close());
    // Deleting asks first (window.confirm).
    page.on("dialog", (dialog) => void dialog.accept());
  });

  test.afterAll(async () => {
    await runAll([
      async () => closeSession && (await closeSession()),
      async () => {
        // The world's subject and the ones the pages made, all named after the tag.
        const { data, error } = await admin
          .from("subjects")
          .select("id")
          .like("name", `${NAME_PREFIX}${world?.tag ?? "none"}%`);
        if (error) throw new Error(`finding the subjects: ${error.code}`);
        for (const subject of data ?? []) await deleteWorld(admin, subject.id);
      },
      async () => reporter && (await deleteUser(admin, reporter.id)),
      async () => adminUser && (await deleteUser(admin, adminUser.id)),
    ]);
  });

  const alpha = () => `${NAME_PREFIX}${world.tag} Alpha`;
  const beta = () => `${NAME_PREFIX}${world.tag} Beta`;

  async function subjectRow(name: string) {
    return page.getByRole("listitem").filter({
      has: page.getByRole("link", { name, exact: true }),
    });
  }

  async function addSubject(name: string, description = "") {
    await page.goto("/admin/subjects");
    const form = page.getByRole("region", { name: "Add a subject" });
    await form.getByLabel("Name", { exact: true }).fill(name);
    await form.getByLabel("Description").fill(description);
    await form.getByRole("button", { name: "Add subject" }).click();
  }

  test.describe("subjects and chapters (AC-ADM-01)", () => {
    test("a subject is added last; bad names are refused with what was typed kept", async () => {
      await addSubject("");
      await expect(page.getByText("Enter a name.")).toBeVisible();

      await addSubject("!!!", "kept description");
      await expect(
        page.getByText("Use at least one letter or number (A to Z, 0 to 9)."),
      ).toBeVisible();
      const form = page.getByRole("region", { name: "Add a subject" });
      await expect(form.getByLabel("Name", { exact: true })).toHaveValue("!!!");
      await expect(form.getByLabel("Description")).toHaveValue(
        "kept description",
      );

      await addSubject(alpha(), "The first of ours.");
      await expect(
        page.getByRole("status").filter({ hasText: "Saved." }),
      ).toBeVisible();
      // Added after every other subject, the suite's own included.
      const names = await page
        .locator("main ul > li")
        .getByRole("link")
        .filter({ hasNotText: /^Edit/ })
        .allTextContents();
      expect(names.at(-1)).toBe(alpha());
      await expect(await subjectRow(alpha())).toContainText(
        "0 chapters, 0 questions",
      );
      await expect(await subjectRow(alpha())).toContainText(
        "The first of ours.",
      );
    });

    test("a name that is the same in another case, or the same slug, is refused", async () => {
      await addSubject(alpha().toUpperCase());
      await expect(
        page.getByText(
          /A subject with this name( or a very similar one)? already exists\./,
        ),
      ).toBeVisible();
      // Nothing was added: still one subject with this tag in the list.
      await expect(
        page.getByRole("link", {
          name: new RegExp(`^${NAME_PREFIX}${world.tag} Alpha$`, "i"),
        }),
      ).toHaveCount(1);
    });

    test("subjects move up and down, and the first and last buttons are disabled", async () => {
      await addSubject(beta());
      const alphaRow = await subjectRow(alpha());
      const betaRow = await subjectRow(beta());
      // Beta is last: it cannot move down; Alpha is just above it.
      await expect(
        betaRow.getByRole("button", { name: `Move ${beta()} down` }),
      ).toBeDisabled();
      const order = async () =>
        (
          await page
            .locator("main ul > li")
            .getByRole("link")
            .filter({
              hasText: new RegExp(`^${NAME_PREFIX}${world.tag} (Alpha|Beta)$`),
            })
            .allTextContents()
        ).join(",");
      expect(await order()).toBe(`${alpha()},${beta()}`);
      await betaRow.getByRole("button", { name: `Move ${beta()} up` }).click();
      await expect.poll(order).toBe(`${beta()},${alpha()}`);
      await alphaRow
        .getByRole("button", { name: `Move ${alpha()} up` })
        .click();
      await expect.poll(order).toBe(`${alpha()},${beta()}`);
      // The first subject of the whole list cannot move up.
      await expect(
        page
          .locator("main ul > li")
          .first()
          .getByRole("button", { name: /^Move .* up$/ }),
      ).toBeDisabled();
    });

    test("deactivating hides a subject from the homepage and shows a badge; activating brings it back", async () => {
      const row = await subjectRow(beta());
      await row.getByRole("button", { name: `Deactivate ${beta()}` }).click();
      await expect(row.getByText("Inactive")).toBeVisible();
      await page.goto("/");
      await expect(page.getByText(beta(), { exact: true })).toHaveCount(0);

      await page.goto("/admin/subjects");
      const again = await subjectRow(beta());
      await again.getByRole("button", { name: `Activate ${beta()}` }).click();
      await expect(again.getByText("Inactive")).toHaveCount(0);
      await page.goto("/");
      await expect(
        page.getByText(beta(), { exact: true }).first(),
      ).toBeVisible();
    });

    test("a subject is renamed and its description cleared; the slug stays", async () => {
      await page.goto("/admin/subjects");
      await (
        await subjectRow(beta())
      )
        .getByRole("link", { name: "Edit" })
        .click();
      await expect(
        page.getByRole("heading", { level: 1, name: beta() }),
      ).toBeVisible();
      const slug = (await page.getByText(/^URL name: /).textContent())?.match(
        /URL name: (\S+)/,
      )?.[1];
      expect(slug).toBeTruthy();

      const renamed = `${beta()} renamed`;
      const details = page.getByRole("region", { name: "Details" });
      await details.getByLabel("Name", { exact: true }).fill(renamed);
      await details.getByLabel("Description").fill("");
      await details.getByRole("button", { name: "Save changes" }).click();
      await expect(
        page.getByRole("status").filter({ hasText: "Saved." }).first(),
      ).toBeVisible();
      await page.reload();
      await expect(
        page.getByRole("heading", { level: 1, name: renamed }),
      ).toBeVisible();
      await expect(page.getByText(`URL name: ${slug}`)).toBeVisible();
      const { data } = await admin
        .from("subjects")
        .select("name, slug, description")
        .eq("slug", slug as string)
        .single();
      expect(data?.name).toBe(renamed);
      expect(data?.description ?? "").toBe("");

      // Taking Alpha's name is refused.
      await details.getByLabel("Name", { exact: true }).fill(alpha());
      await details.getByRole("button", { name: "Save changes" }).click();
      await expect(
        page.getByText(
          /A subject with this name( or a very similar one)? already exists\./,
        ),
      ).toBeVisible();
    });

    test("chapters: add, a duplicate is refused, rename, deactivate, delete an empty one", async () => {
      await page.goto("/admin/subjects");
      await (
        await subjectRow(alpha())
      )
        .getByRole("link", { name: "Edit" })
        .click();
      const chapters = page.getByRole("region", { name: "Chapters" });
      const add = async (name: string) => {
        await chapters.getByLabel("Chapter name", { exact: true }).fill(name);
        await chapters.getByRole("button", { name: "Add chapter" }).click();
      };
      await add("Alpha one");
      await expect(
        chapters.getByLabel("Name of chapter Alpha one"),
      ).toBeVisible();
      await add("Alpha two");
      await expect(
        chapters.getByLabel("Name of chapter Alpha two"),
      ).toBeVisible();

      await add("alpha ONE");
      await expect(
        page.getByText("This subject already has a chapter with this name."),
      ).toBeVisible();

      const row = (name: string) =>
        chapters.getByRole("listitem").filter({
          has: page.getByLabel(`Name of chapter ${name}`),
        });
      await page.getByLabel("Name of chapter Alpha two").fill("Alpha 2");
      await row("Alpha two").getByRole("button", { name: "Rename" }).click();
      await expect(
        chapters.getByLabel("Name of chapter Alpha 2"),
      ).toBeVisible();

      await row("Alpha 2").getByRole("button", { name: "Deactivate" }).click();
      await expect(row("Alpha 2").getByText("Inactive")).toBeVisible();
      await row("Alpha 2").getByRole("button", { name: "Activate" }).click();
      await expect(row("Alpha 2").getByText("Inactive")).toHaveCount(0);

      // The order: moving Alpha 2 up puts it before Alpha one.
      await row("Alpha 2").getByRole("button", { name: "Up" }).click();
      await expect
        .poll(async () =>
          chapters
            .getByRole("listitem")
            .first()
            .getByRole("textbox")
            .inputValue(),
        )
        .toBe("Alpha 2");

      await row("Alpha one")
        .getByRole("button", { name: "Delete Alpha one" })
        .click();
      await expect(
        chapters.getByLabel("Name of chapter Alpha one"),
      ).toHaveCount(0);
    });

    test("deleting a subject or a chapter that holds questions is refused; an empty subject is deleted", async () => {
      // The world's subject has a chapter with 4 questions.
      await page.goto(`/admin/subjects/${world.subjectId}`);
      const chapterRow = page
        .getByRole("region", { name: "Chapters" })
        .getByRole("listitem")
        .filter({
          has: page.getByLabel(`Name of chapter Chapter ${world.tag}`),
        });
      await expect(chapterRow).toContainText("4 questions");
      await chapterRow
        .getByRole("button", { name: `Delete Chapter ${world.tag}` })
        .click();
      await expect(chapterRow.getByRole("alert")).toContainText(
        /Deactivate it instead|deactivate/i,
      );

      await page.getByRole("button", { name: "Delete subject" }).click();
      await expect(
        page.getByText(
          "This subject still has chapters, questions or tests, so it cannot be deleted. Deactivate it instead.",
        ),
      ).toBeVisible();
      // Untouched: the questions are still there.
      const { count } = await admin
        .from("questions")
        .select("id", { count: "exact", head: true })
        .eq("subject_id", world.subjectId);
      expect(count).toBe(4);

      // An empty subject can go (the renamed Beta has no chapters).
      const { data: betaRow } = await admin
        .from("subjects")
        .select("id")
        .like("name", `${beta()}%`)
        .single();
      await page.goto(`/admin/subjects/${betaRow?.id}`);
      await page.getByRole("button", { name: "Delete subject" }).click();
      await expect(page).toHaveURL(/\/admin\/subjects$/);
      const { count: left } = await admin
        .from("subjects")
        .select("id", { count: "exact", head: true })
        .like("name", `${beta()}%`);
      expect(left).toBe(0);
    });

    test("a malformed or unknown subject id is a 404", async () => {
      for (const id of ["not-a-uuid", "00000000-0000-4000-8000-000000000000"]) {
        const response = await page.goto(`/admin/subjects/${id}`);
        expect(response?.status(), id).toBe(404);
      }
    });
  });

  test.describe("the question form (AC-ADM-02)", () => {
    const field = (label: string) => page.getByLabel(label, { exact: true });
    const submit = () => page.getByRole("button", { name: "Create question" });

    async function fillBasics(stem: string) {
      await field("Subject").selectOption({ label: world.subjectName });
      await field("Chapter").selectOption({ label: `Chapter ${world.tag}` });
      await field("Question").fill(stem);
      await field("Option A").fill("First option");
      await field("Option B").fill("Second option");
    }

    test("saving an empty form lists the missing fields; the options are named once the rest is valid", async () => {
      await page.goto("/admin/questions/new");
      await submit().click();
      for (const message of [
        "Choose a subject.",
        "Choose a chapter.",
        "Enter the question.",
        "Choose the correct option.",
        "Enter an explanation.",
      ]) {
        await expect(
          page.getByText(message, { exact: true }),
          message,
        ).toBeVisible();
      }
      // Known limit (W5-02): the rule about the options runs only when every other field
      // is valid, so "Enter option A." is not in the list above. It shows next.
      await expect(
        page.getByText("Enter option A.", { exact: true }),
      ).toHaveCount(0);

      await field("Subject").selectOption({ label: world.subjectName });
      await field("Chapter").selectOption({ label: `Chapter ${world.tag}` });
      await field("Question").fill(`E2E ${world.tag} options missing`);
      await field("Explanation").fill("Because.");
      await field("Difficulty").selectOption("easy");
      await field("Status").selectOption("draft");
      await page
        .getByRole("radio", { name: "Option A is the correct answer" })
        .check();
      await submit().click();
      await expect(
        page.getByText("Enter option A.", { exact: true }),
      ).toBeVisible();
      await expect(
        page.getByText("Enter option B.", { exact: true }),
      ).toBeVisible();
      const { count } = await admin
        .from("questions")
        .select("id", { count: "exact", head: true })
        .eq("subject_id", world.subjectId)
        .ilike("stem", "%options missing%");
      expect(count).toBe(0);
    });

    test("a refused save keeps everything typed, and a missing correct option or explanation is named", async () => {
      await page.goto("/admin/questions/new");
      const stem = `E2E ${world.tag} form question`;
      await fillBasics(stem);
      await field("Option C (optional)").fill("Third option");
      await submit().click();
      await expect(page.getByText("Choose the correct option.")).toBeVisible();
      await expect(page.getByText("Enter an explanation.")).toBeVisible();
      // What was typed is still there, the selects included.
      await expect(field("Question")).toHaveValue(stem);
      await expect(field("Option A")).toHaveValue("First option");
      await expect(field("Option C (optional)")).toHaveValue("Third option");
      await expect(field("Subject")).toHaveValue(world.subjectId);
      await expect(field("Chapter")).toHaveValue(world.chapterId);
    });

    test("an empty correct option, a gap between options and a repeated option are refused", async () => {
      await page.goto("/admin/questions/new");
      await fillBasics(`E2E ${world.tag} option rules`);
      await field("Explanation").fill("Because.");
      await field("Difficulty").selectOption("easy");
      await field("Status").selectOption("draft");

      // The correct option is C but C is empty.
      await page
        .getByRole("radio", { name: "Option C is the correct answer" })
        .check();
      await submit().click();
      await expect(
        page.getByText("Option C is empty. Choose an option that has text."),
      ).toBeVisible();

      // A gap: D filled while C is empty.
      await page
        .getByRole("radio", { name: "Option B is the correct answer" })
        .check();
      await field("Option D (optional)").fill("Fourth option");
      await submit().click();
      await expect(page.getByText("Fill in option C first.")).toBeVisible();

      // The same text twice.
      await field("Option D (optional)").fill("");
      await field("Option B").fill("First option");
      await submit().click();
      await expect(page.getByText("Same as option A.")).toBeVisible();

      const { count } = await admin
        .from("questions")
        .select("id", { count: "exact", head: true })
        .eq("subject_id", world.subjectId)
        .ilike("stem", "%option rules%");
      expect(count).toBe(0);
    });

    test("a valid question is saved with exactly one answer key, then edited and deleted", async () => {
      await page.goto("/admin/questions/new");
      const stem = `E2E ${world.tag} saved question`;
      await fillBasics(stem);
      await page
        .getByRole("radio", { name: "Option B is the correct answer" })
        .check();
      await field("Explanation").fill(`${world.marker} saved`);
      await field("Difficulty").selectOption("hard");
      await field("Status").selectOption("published");
      await submit().click();
      await expect(page).toHaveURL(/\/admin\/questions$/);

      const { data: saved } = await admin
        .from("questions")
        .select("id, difficulty, status, chapter_id")
        .eq("subject_id", world.subjectId)
        .eq("stem", stem)
        .single();
      expect(saved?.difficulty).toBe("hard");
      expect(saved?.status).toBe("published");
      expect(saved?.chapter_id).toBe(world.chapterId);
      const keys = await admin
        .from("question_solutions")
        .select("correct_option, explanation")
        .eq("question_id", saved?.id as string);
      expect(keys.data).toEqual([
        { correct_option: "B", explanation: `${world.marker} saved` },
      ]);

      // Edit: the stored values are shown; a change survives a reload.
      await page.goto(`/admin/questions/${saved?.id}`);
      await expect(
        page.getByRole("heading", { name: "Edit question" }),
      ).toBeVisible();
      await expect(field("Question")).toHaveValue(stem);
      await expect(
        page.getByRole("radio", { name: "Option B is the correct answer" }),
      ).toBeChecked();
      await page
        .getByRole("radio", { name: "Option A is the correct answer" })
        .check();
      await field("Status").selectOption("draft");
      await page.getByRole("button", { name: "Save changes" }).click();
      await expect(
        page.getByRole("status").filter({ hasText: "Saved." }),
      ).toBeVisible();
      await page.reload();
      await expect(
        page.getByRole("radio", { name: "Option A is the correct answer" }),
      ).toBeChecked();
      await expect(field("Status")).toHaveValue("draft");
      const after = await admin
        .from("question_solutions")
        .select("correct_option")
        .eq("question_id", saved?.id as string);
      expect(after.data).toEqual([{ correct_option: "A" }]);

      // An unused question can be deleted: it goes, with its key.
      await page.getByRole("button", { name: "Delete question" }).click();
      await expect(page).toHaveURL(/\/admin\/questions$/);
      const gone = await admin
        .from("questions")
        .select("id", { count: "exact", head: true })
        .eq("id", saved?.id as string);
      expect(gone.count).toBe(0);
    });

    test("a malformed or unknown question id is a 404", async () => {
      for (const id of ["not-a-uuid", "00000000-0000-4000-8000-000000000000"]) {
        const response = await page.goto(`/admin/questions/${id}`);
        expect(response?.status(), id).toBe(404);
      }
    });
  });

  test.describe("creating a test (AC-ADM-05)", () => {
    const field = (label: string) => page.getByLabel(label, { exact: true });

    async function startTest(title: string) {
      await page.goto("/admin/tests/new");
      await field("Title").fill(title);
      await field("Type").selectOption({ label: "Subject test" });
      await field("Subject").selectOption({ label: world.subjectName });
    }

    test("the matching count follows the scope and the difficulty", async () => {
      await startTest(`${NAME_PREFIX}${world.tag} count`);
      await expect(
        page.getByText("4 published questions match this scope."),
      ).toBeVisible();
      await field("Difficulty").selectOption("medium");
      await expect(
        page.getByText("2 published questions match this scope."),
      ).toBeVisible();
      await field("Difficulty").selectOption("hard");
      await expect(
        page.getByText("1 published question matches this scope."),
      ).toBeVisible();
    });

    // DEC-73: every test is the GPAT pattern, so the form has no duration or count.
    test("the form shows the GPAT pattern and has no duration or question count to type", async () => {
      await startTest(`${NAME_PREFIX}${world.tag} pattern`);
      await expect(
        page.getByText("GPAT pattern", { exact: true }),
      ).toBeVisible();
      await expect(
        page.getByText(
          "Every test is 180 minutes and 125 questions, out of 500 marks.",
        ),
      ).toBeVisible();
      await expect(
        page.getByText(
          "+4 for each correct answer, -1 for each incorrect answer, 0 for a skipped question.",
        ),
      ).toBeVisible();
      await expect(page.getByLabel("Duration (minutes)")).toHaveCount(0);
      await expect(page.getByLabel("Number of questions")).toHaveCount(0);
    });

    test("a test that cannot be filled cannot be published, and says how many match", async () => {
      await startTest(`${NAME_PREFIX}${world.tag} too big`);
      await field("Status").selectOption("published");
      await page.getByRole("button", { name: "Create test" }).click();
      await expect(
        page.getByText(
          "Only 4 published questions match this test, and it needs 125. Add questions or choose a wider scope.",
        ),
      ).toBeVisible();
      await expect(page).toHaveURL(/\/admin\/tests\/new$/);
      const { count } = await admin
        .from("tests")
        .select("id", { count: "exact", head: true })
        .eq("subject_id", world.subjectId);
      expect(count).toBe(0);
    });

    // A draft: publishing needs 125 matching questions, and this world has 4.
    test("a test is created with the GPAT pattern whatever is posted, and listed", async () => {
      const title = `${NAME_PREFIX}${world.tag} made by hand`;
      await startTest(title);
      await field("Difficulty").selectOption("medium");
      await field("Status").selectOption("draft");
      // A duration and a count put into the form from the page: the server ignores both.
      await page.evaluate(() => {
        // The test form, not the logout form that sits in the page header.
        const form = document.querySelector("main form") as HTMLFormElement;
        for (const [name, value] of [
          ["durationMinutes", "15"],
          ["questionCount", "2"],
        ]) {
          const input = document.createElement("input");
          input.type = "hidden";
          input.name = name;
          input.value = value;
          form.appendChild(input);
        }
      });
      await page.getByRole("button", { name: "Create test" }).click();
      await expect(page).toHaveURL(/\/admin\/tests$/);
      await expect(page.getByRole("link", { name: title })).toBeVisible();
      const { data } = await admin
        .from("tests")
        .select(
          "duration_minutes, question_count, difficulty, is_published, test_type",
        )
        .eq("subject_id", world.subjectId)
        .single();
      expect(data).toEqual({
        duration_minutes: 180,
        question_count: 125,
        difficulty: "medium",
        is_published: false,
        test_type: "subject",
      });
    });
  });

  test.describe("reports", () => {
    test("an open report is listed with its reporter and reason, and can be resolved or dismissed", async () => {
      const [first, second] = world.questions;
      const reasons = [
        `${world.tag} wrong answer key`,
        `${world.tag} typo in option`,
      ];
      for (const [index, question] of [first, second].entries()) {
        const { error } = await admin.from("question_reports").insert({
          question_id: question.id,
          user_id: reporter.id,
          reason: reasons[index],
        });
        expect(error).toBeNull();
      }

      await page.goto("/admin/reports");
      for (const reason of reasons) {
        await expect(page.getByText(reason)).toBeVisible();
      }
      await expect(page.getByText(reporter.name).first()).toBeVisible();

      await page
        .getByRole("button", {
          name: new RegExp(`^Resolve the report on ${first.stem.slice(0, 40)}`),
        })
        .click();
      await expect(page.getByText(reasons[0])).toHaveCount(0);
      await page
        .getByRole("button", {
          name: new RegExp(
            `^Dismiss the report on ${second.stem.slice(0, 40)}`,
          ),
        })
        .click();
      await expect(page.getByText(reasons[1])).toHaveCount(0);

      await page.getByRole("link", { name: "Resolved" }).click();
      await expect(page.getByText(reasons[0])).toBeVisible();
      await page.getByRole("link", { name: "Dismissed" }).click();
      await expect(page.getByText(reasons[1])).toBeVisible();

      const { data } = await admin
        .from("question_reports")
        .select("reason, status, resolved_by")
        .in("question_id", [first.id, second.id]);
      const byReason = Object.fromEntries(
        (data ?? []).map((r) => [r.reason, r]),
      );
      expect(byReason[reasons[0]]?.status).toBe("resolved");
      expect(byReason[reasons[1]]?.status).toBe("dismissed");
      expect(byReason[reasons[0]]?.resolved_by).toBe(adminUser.id);
    });
  });
});
