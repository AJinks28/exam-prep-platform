import { runAll } from "./helpers/cleanup";
import { expect, test, type Page } from "@playwright/test";
import { adminClient, type Admin } from "./helpers/admin";
import { openSession } from "./helpers/app";
import { createUser, deleteUser, type TestUser } from "./helpers/users";
import { createWorld, deleteWorld, type World } from "./helpers/world";

// The bulk question upload (AC-ADM-04, W2-04): the template, the preview with row-level
// errors, importing the valid rows after confirmation, and the files it refuses. Before
// W5-02 this was checked by hand in Week 2 only. The .xlsx path and the hostile files
// (zip bombs, entity expansion) are covered by the unit tests in src/lib/import, which
// build real workbooks; a file saved from Excel itself has still not been tried.
// The CSV rows name the world's own subject and chapter, so they resolve, and the
// clean-up (the world and everything in it) removes what the import made.
// The tests run in order and share fixtures: run the whole file, not one test of it.
const COLUMNS = [
  "subject",
  "chapter",
  "question",
  "option_a",
  "option_b",
  "option_c",
  "option_d",
  "option_e",
  "correct_option",
  "explanation",
  "difficulty",
  "status",
] as const;
const HEADER = COLUMNS.join(",");

function csvValue(value: string): string {
  return /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

type Row = Partial<Record<(typeof COLUMNS)[number], string>>;

function line(row: Row): string {
  return COLUMNS.map((column) => csvValue(row[column] ?? "")).join(",");
}

function csv(lines: string[]): Buffer {
  return Buffer.from([HEADER, ...lines].join("\n"), "utf8");
}

test.describe("bulk upload", () => {
  let admin: Admin;
  let adminUser: TestUser;
  let student: TestUser;
  let world: World;
  let page: Page;
  let studentPage: Page;
  const closers: (() => Promise<void>)[] = [];

  test.beforeAll(async ({ browser }) => {
    admin = adminClient();
    adminUser = await createUser(admin, { role: "admin" });
    student = await createUser(admin, { plan: "none" });
    world = await createWorld(admin, 1);
    const a = await openSession(browser, adminUser);
    const s = await openSession(browser, student);
    page = a.page;
    studentPage = s.page;
    closers.push(
      async () => void (await a.context.close()),
      async () => void (await s.context.close()),
    );
  });

  test.afterAll(async () => {
    await runAll([
      ...closers.map((close) => async () => close()),
      async () => world && (await deleteWorld(admin, world.subjectId)),
      async () => student && (await deleteUser(admin, student.id)),
      async () => adminUser && (await deleteUser(admin, adminUser.id)),
    ]);
  });

  const chapterName = () => `Chapter ${world.tag}`;
  const good = (n: number, extra: Row = {}): Row => ({
    subject: world.subjectName,
    chapter: chapterName(),
    question: `E2E ${world.tag} imported ${n}`,
    option_a: "Alpha",
    option_b: "Beta",
    option_c: "Gamma",
    correct_option: "B",
    explanation: `${world.marker} imported ${n}`,
    difficulty: "medium",
    ...extra,
  });

  async function choose(
    file: { name: string; buffer: Buffer },
    mimeType = "text/csv",
  ) {
    await page.goto("/admin/questions/import");
    await page.getByLabel("File (.csv or .xlsx, up to 5 MB)").setInputFiles({
      name: file.name,
      mimeType,
      buffer: file.buffer,
    });
  }

  const check = () => page.getByRole("button", { name: "Check file" });

  async function storedImports() {
    const { data, error } = await admin
      .from("questions")
      .select("id, stem, status, difficulty, options")
      .eq("subject_id", world.subjectId)
      .like("stem", `E2E ${world.tag} imported%`);
    expect(error).toBeNull();
    return data ?? [];
  }

  test("only an admin reaches the page and the template", async ({
    browser,
  }) => {
    const visitor = await browser.newContext();
    const visitorPage = await visitor.newPage();
    for (const path of [
      "/admin/questions/import",
      "/admin/questions/import/template",
    ]) {
      await visitorPage.goto(path);
      await expect(visitorPage, `visitor: ${path}`).toHaveURL(/\/login/);
      await studentPage.goto(path);
      await expect(studentPage, `student: ${path}`).toHaveURL(/\/dashboard/);
    }
    await visitor.close();
  });

  test("the template is a UTF-8 CSV with the header and two example rows", async () => {
    await page.goto("/admin/questions/import");
    await expect(
      page.getByRole("heading", { level: 1, name: "Import questions" }),
    ).toBeVisible();
    const response = await page.request.get("/admin/questions/import/template");
    expect(response.status()).toBe(200);
    const headers = response.headers();
    expect(headers["content-type"]).toContain("text/csv");
    expect(headers["content-disposition"]).toContain(
      "question-import-template.csv",
    );
    expect(headers["cache-control"]).toContain("no-store");
    const body = await response.body();
    // The byte order mark makes Excel read the file as UTF-8.
    expect([...body.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const lines = body
      .toString("utf8")
      .replace(new RegExp(`^${String.fromCharCode(0xfeff)}`), "")
      .trim()
      .split(/\r?\n/);
    expect(lines[0]).toBe(HEADER);
    expect(lines).toHaveLength(3);
  });

  test("a clean file previews, then imports: names in other case and spacing resolve, values are normalised", async () => {
    const rows = [
      good(1, {
        subject: `  ${world.subjectName.toLowerCase()} `,
        chapter: chapterName().toUpperCase(),
        correct_option: "b",
        difficulty: "Hard",
        option_a: "Costs ₹50, then more",
        explanation: `${world.marker} imported 1 with a\nline break`,
      }),
      good(2),
      good(3, { correct_option: "C", status: "draft" }),
    ];
    await choose({ name: "clean.csv", buffer: csv(rows.map(line)) });
    await check().click();
    const status = page.getByRole("status").filter({ hasText: /rows? read/ });
    await expect(status).toContainText("3 rows read: 3 ready to import");
    await expect(status).toContainText(
      "2 will be published and 1 saved as draft",
    );
    await expect(page.getByText("Problems (")).toHaveCount(0);
    // Checking stores nothing.
    expect(await storedImports()).toHaveLength(0);

    await page.getByRole("button", { name: "Import 3 questions" }).click();
    await expect(
      page.getByRole("status").filter({ hasText: "Imported 3 questions." }),
    ).toBeVisible();

    const stored = await storedImports();
    expect(stored).toHaveLength(3);
    const first = stored.find((q) => q.stem === `E2E ${world.tag} imported 1`);
    expect(first?.difficulty).toBe("hard");
    expect(first?.status).toBe("published");
    expect(JSON.stringify(first?.options)).toContain("Costs ₹50, then more");
    expect(
      stored.find((q) => q.stem === `E2E ${world.tag} imported 3`)?.status,
    ).toBe("draft");
    // Each has exactly one answer key, with the right option and a line break kept.
    const { data: keys } = await admin
      .from("question_solutions")
      .select("question_id, correct_option, explanation")
      .in(
        "question_id",
        stored.map((q) => q.id),
      );
    expect(keys).toHaveLength(3);
    const keyOf = (id?: string) => keys?.find((k) => k.question_id === id);
    expect(keyOf(first?.id)?.correct_option).toBe("B");
    expect(keyOf(first?.id)?.explanation).toContain("a\nline break");
    expect(
      keyOf(stored.find((q) => q.stem.endsWith("imported 3"))?.id)
        ?.correct_option,
    ).toBe("C");
  });

  test("every kind of mistake is listed with its row; only the valid rows import; the same file again offers nothing", async () => {
    const stored = world.questions[0].stem;
    const rows = [
      line(good(10)), // row 2: valid
      line(good(11, { subject: "No such subject" })), // row 3
      line(good(12, { chapter: "No such chapter" })), // row 4
      line(good(13, { difficulty: "extreme" })), // row 5
      line(good(10)), // row 6: the same question as row 2
      line(good(14, { question: stored })), // row 7: already stored
      line(good(15, { explanation: "" })), // row 8
      line(good(16, { correct_option: "E" })), // row 9: option E has no text
      line(good(17, { option_b: "Alpha" })), // row 10: option B repeats A
      "", // row 11: a blank line is skipped, but it still counts as a row
      line(good(18, { status: "draft" })), // row 12: valid, right after the blank line
      line(good(19, { subject: "Another missing subject" })), // row 13: its number is pinned
    ];
    const buffer = csv(rows);
    await choose({ name: "mistakes.csv", buffer });
    await check().click();

    const status = page.getByRole("status").filter({ hasText: /rows? read/ });
    await expect(status).toContainText(
      "11 rows read: 2 ready to import, 9 rows with problems",
    );
    await expect(status).toContainText(
      "1 will be published and 1 saved as draft",
    );
    // Only the list of problems: the sample of what will be imported also has "Row N" items,
    // and those have no error message.
    const problem = (row: number) =>
      page
        .getByRole("listitem")
        .filter({ hasText: new RegExp(`^Row ${row}\\b`) })
        .filter({ has: page.locator(".text-destructive") });
    await expect(problem(3)).toContainText('Unknown subject "No such subject"');
    await expect(problem(4)).toContainText('Unknown chapter "No such chapter"');
    await expect(problem(5)).toContainText("Use easy, medium or hard.");
    await expect(problem(6)).toContainText(
      "Same question as row 2 in this file.",
    );
    await expect(problem(7)).toContainText(
      "A question with this text already exists in this chapter.",
    );
    await expect(problem(8)).toContainText("Enter an explanation.");
    await expect(problem(9)).toContainText("Option E is empty");
    await expect(problem(10)).toContainText("Same as option A.");
    // The row after the blank line keeps the spreadsheet's number: 13, not 12.
    await expect(problem(13)).toContainText(
      'Unknown subject "Another missing subject"',
    );
    // The valid rows and the skipped blank line are not problems.
    for (const row of [2, 11, 12]) {
      await expect(problem(row), `row ${row}`).toHaveCount(0);
    }

    await page.getByRole("button", { name: "Import 2 questions" }).click();
    const done = page
      .getByRole("status")
      .filter({ hasText: "Imported 2 questions." });
    await expect(done).toContainText("9 rows with problems were skipped");

    const stems = (await storedImports()).map((q) => q.stem);
    expect(stems).toEqual(
      expect.arrayContaining([
        `E2E ${world.tag} imported 10`,
        `E2E ${world.tag} imported 18`,
      ]),
    );
    for (const n of [11, 12, 13, 14, 15, 16, 17]) {
      expect(stems, `row for question ${n} must not be stored`).not.toContain(
        `E2E ${world.tag} imported ${n}`,
      );
    }

    // The same file again: nothing is left to import, and nothing is added twice.
    const before = (await storedImports()).length;
    await choose({ name: "mistakes.csv", buffer });
    await check().click();
    await expect(page.getByText("Nothing can be imported yet.")).toBeVisible();
    await expect(page.getByRole("button", { name: /^Import \d/ })).toHaveCount(
      0,
    );
    expect((await storedImports()).length).toBe(before);
  });

  test("extra columns are listed as not used", async () => {
    const buffer = Buffer.from(
      [`${HEADER},notes`, `${line(good(30))},ignore me`].join("\n"),
      "utf8",
    );
    await choose({ name: "extra.csv", buffer });
    await check().click();
    await expect(page.getByText("Columns not used: notes.")).toBeVisible();
    await expect(
      page.getByRole("status").filter({ hasText: /rows? read/ }),
    ).toContainText("1 row read: 1 ready to import");
  });

  test.describe("files that are refused with a plain message", () => {
    const manyRows = () =>
      csv(
        Array.from({ length: 5001 }, (_, i) =>
          line(good(100 + i, { question: `bulk ${world.tag} ${i}` })),
        ),
      );
    const cases: [
      string,
      () => { name: string; buffer: Buffer; mime?: string },
      RegExp,
    ][] = [
      [
        "an empty file",
        () => ({ name: "empty.csv", buffer: Buffer.alloc(0) }),
        /The file is empty\./,
      ],
      [
        "a header with no questions",
        () => ({ name: "header-only.csv", buffer: csv([]) }),
        /no questions below the first row|The file has no rows/,
      ],
      [
        "missing columns",
        () => ({
          name: "short.csv",
          buffer: Buffer.from("subject,chapter,question\nA,B,C\n", "utf8"),
        }),
        /These columns are missing from the first row: option_a/,
      ],
      [
        "a CSV that is not UTF-8",
        () => ({
          name: "latin1.csv",
          buffer: Buffer.concat([
            Buffer.from(`${HEADER}\n`, "utf8"),
            Buffer.from([0x63, 0x61, 0x66, 0xe9, 0x2c, 0xe9, 0x0a]),
          ]),
        }),
        /This file is not UTF-8 text/,
      ],
      [
        "an .xlsx that is not a workbook",
        () => ({
          name: "fake.xlsx",
          buffer: Buffer.from("PK\u0003\u0004 this is not a workbook", "utf8"),
          mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        }),
        /This is not a readable \.xlsx file\.|The file could not be read/,
      ],
      [
        "more than 5,000 rows",
        () => ({ name: "many.csv", buffer: manyRows() }),
        /more than 5,000 questions\. Split it into smaller files/,
      ],
      [
        "a file over 5 MB",
        () => ({
          name: "huge.csv",
          buffer: Buffer.alloc(5 * 1024 * 1024 + 10, 0x61),
        }),
        /The file is larger than 5 MB\./,
      ],
    ];
    for (const [title, build, message] of cases) {
      test(`${title}`, async () => {
        const built = build();
        const before = (await storedImports()).length;
        await choose(
          { name: built.name, buffer: built.buffer },
          built.mime ?? "text/csv",
        );
        if (await check().isEnabled()) await check().click();
        await expect(
          page.getByRole("alert").filter({ hasText: message }),
        ).toBeVisible();
        // Refused: no preview, nothing to import, nothing stored.
        await expect(
          page.getByRole("button", { name: /^Import \d/ }),
        ).toHaveCount(0);
        expect((await storedImports()).length).toBe(before);
      });
    }
  });

  test("the page fits a phone: nothing makes it scroll sideways, with a long problem list", async () => {
    await page.setViewportSize({ width: 360, height: 800 });
    const rows = Array.from({ length: 30 }, (_, i) =>
      line(
        good(200 + i, {
          subject: `No such subject with a long name number ${i} that keeps going and going`,
        }),
      ),
    );
    await choose({ name: "long.csv", buffer: csv(rows) });
    await check().click();
    await expect(page.getByText("Problems (")).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    await page.setViewportSize({ width: 1280, height: 720 });
  });
});
