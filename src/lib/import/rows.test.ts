import { describe, expect, it } from "vitest";
import {
  mapColumns,
  normalizeHeader,
  normalizeName,
  referencedChapterIds,
  validateTable,
  type Catalog,
  type ExistingStems,
} from "@/lib/import/rows";

const MATH = "11111111-1111-4111-8111-111111111111";
const PHYS = "22222222-2222-4222-8222-222222222222";
const ALGEBRA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const PERCENT = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const MOTION = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

const catalog: Catalog = {
  subjects: [
    { id: MATH, name: "Mathematics" },
    { id: PHYS, name: "Physics" },
  ],
  chapters: [
    { id: ALGEBRA, subjectId: MATH, name: "Algebra" },
    { id: PERCENT, subjectId: MATH, name: "Percentages" },
    { id: MOTION, subjectId: PHYS, name: "Motion" },
  ],
};

const header = [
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
];

function row(overrides: Partial<Record<(typeof header)[number], string>> = {}) {
  const base: Record<string, string> = {
    subject: "Mathematics",
    chapter: "Algebra",
    question: "What is 2 + 2?",
    option_a: "3",
    option_b: "4",
    option_c: "5",
    option_d: "",
    option_e: "",
    correct_option: "B",
    explanation: "Adding gives four.",
    difficulty: "easy",
    ...overrides,
  };
  return header.map((column) => base[column]);
}

const none: ExistingStems = new Map();

describe("normalizeHeader and normalizeName", () => {
  it("makes headers forgiving", () => {
    expect(normalizeHeader(" Option A ")).toBe("option_a");
    expect(normalizeHeader("OPTION-B")).toBe("option_b");
    expect(normalizeHeader("\uFEFFsubject")).toBe("subject");
    expect(normalizeHeader("Correct  Option")).toBe("correct_option");
  });

  it("compares names ignoring case and spacing", () => {
    expect(normalizeName("  General   KNOWLEDGE ")).toBe("general knowledge");
    expect(normalizeName("Café")).toBe(normalizeName("Café"));
  });
});

describe("mapColumns", () => {
  it("finds columns in any order and reports missing, ignored and repeated ones", () => {
    const map = mapColumns(["Question", "subject", "Notes", "subject", ""]);
    expect(map.index.question).toBe(0);
    expect(map.index.subject).toBe(1);
    expect(map.ignored).toEqual(["Notes"]);
    expect(map.duplicated).toEqual(["subject"]);
    expect(map.missing).toEqual([
      "chapter",
      "option_a",
      "option_b",
      "correct_option",
      "explanation",
      "difficulty",
    ]);
  });

  it("does not require the optional columns", () => {
    expect(
      mapColumns(header.filter((h) => !h.match(/option_[cde]/))).missing,
    ).toEqual([]);
  });
});

describe("validateTable: the header", () => {
  it("rejects an empty file", () => {
    expect(validateTable([], catalog, none).headerError).toBe(
      "The file has no rows.",
    );
  });

  it("names the missing columns", () => {
    const result = validateTable([["subject", "question"]], catalog, none);
    expect(result.headerError).toContain("chapter, option_a");
    expect(result.valid).toEqual([]);
  });

  it("rejects a repeated column", () => {
    const result = validateTable(
      [[...header, "subject"], row()],
      catalog,
      none,
    );
    expect(result.headerError).toContain("subject appears more than once");
  });

  it("lists ignored columns without failing", () => {
    const result = validateTable(
      [
        [...header, "notes"],
        [...row(), "x"],
      ],
      catalog,
      none,
    );
    expect(result.headerError).toBeUndefined();
    expect(result.ignoredColumns).toEqual(["notes"]);
    expect(result.valid).toHaveLength(1);
  });
});

describe("validateTable: a good row", () => {
  it("becomes an import row with ids, options and defaults", () => {
    const result = validateTable([header, row()], catalog, none);
    expect(result.issues).toEqual([]);
    expect(result.total).toBe(1);
    expect(result.valid).toEqual([
      {
        row: 2,
        subjectId: MATH,
        chapterId: ALGEBRA,
        stem: "What is 2 + 2?",
        options: [
          { key: "A", text: "3" },
          { key: "B", text: "4" },
          { key: "C", text: "5" },
        ],
        correct: "B",
        explanation: "Adding gives four.",
        difficulty: "easy",
        status: "published",
      },
    ]);
  });

  it("accepts different case for names, correct option, difficulty and status", () => {
    const withStatus = [
      [...header, "status"],
      [
        ...row({
          subject: "  MATHEMATICS ",
          chapter: "percentages",
          correct_option: "b",
          difficulty: "HARD",
        }),
        "Draft",
      ],
    ];
    const [good] = validateTable(withStatus, catalog, none).valid;
    expect(good).toMatchObject({
      subjectId: MATH,
      chapterId: PERCENT,
      correct: "B",
      difficulty: "hard",
      status: "draft",
    });
  });

  it("numbers rows as the spreadsheet does and skips blank rows", () => {
    const table = [
      header,
      row(),
      header.map(() => ""),
      ["", " ", ""],
      row({
        question: "Second?",
        option_a: "p",
        option_b: "q",
        option_c: "",
        correct_option: "A",
      }),
    ];
    const result = validateTable(table, catalog, none);
    expect(result.total).toBe(2);
    expect(result.valid.map((r) => r.row)).toEqual([2, 5]);
  });

  it("keeps line breaks in the question as LF", () => {
    const result = validateTable(
      [header, row({ question: "One\r\nTwo" })],
      catalog,
      none,
    );
    expect(result.valid[0].stem).toBe("One\nTwo");
  });
});

describe("validateTable: names are matched, never created", () => {
  it("reports an unknown subject once, without also faulting the chapter", () => {
    const result = validateTable(
      [header, row({ subject: "Chemistry" })],
      catalog,
      none,
    );
    expect(result.valid).toEqual([]);
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0]).toMatchObject({ row: 2, column: "subject" });
    expect(result.issues[0].message).toContain('Unknown subject "Chemistry"');
  });

  it("reports an unknown chapter, and a chapter that belongs to another subject", () => {
    const result = validateTable(
      [header, row({ chapter: "Optics" }), row({ chapter: "Motion" })],
      catalog,
      none,
    );
    expect(result.issues.map((i) => [i.row, i.column])).toEqual([
      [2, "chapter"],
      [3, "chapter"],
    ]);
    expect(result.issues[1].message).toContain(
      'Unknown chapter "Motion" in Mathematics',
    );
  });

  it("asks for an empty subject or chapter", () => {
    const result = validateTable(
      [header, row({ subject: "", chapter: "" })],
      catalog,
      none,
    );
    expect(result.issues.map((i) => i.message)).toEqual([
      "Enter the subject.",
      "Enter the chapter.",
    ]);
  });

  it("reports names that collide once case is ignored", () => {
    const clash: Catalog = {
      subjects: [
        { id: MATH, name: "Maths" },
        { id: PHYS, name: "MATHS" },
      ],
      chapters: [],
    };
    const result = validateTable(
      [header, row({ subject: "maths" })],
      clash,
      none,
    );
    expect(result.issues[0].message).toContain("More than one subject");
  });
});

describe("validateTable: the same rules as the question form", () => {
  const messages = (overrides: Parameters<typeof row>[0]) =>
    validateTable([header, row(overrides)], catalog, none).issues.map(
      (i) => `${i.column}: ${i.message}`,
    );

  it("requires the question, options A and B, and the explanation", () => {
    expect(messages({ question: "" })).toEqual([
      "question: Enter the question.",
    ]);
    expect(messages({ option_a: "", correct_option: "B" })).toEqual([
      "option_a: Enter option A.",
    ]);
    expect(messages({ explanation: "  " })).toEqual([
      "explanation: Enter an explanation.",
    ]);
  });

  it("needs a correct option that is A to E and has text", () => {
    expect(messages({ correct_option: "" })).toEqual([
      "correct_option: Use A, B, C, D or E.",
    ]);
    expect(messages({ correct_option: "F" })).toEqual([
      "correct_option: Use A, B, C, D or E.",
    ]);
    expect(messages({ correct_option: "D" })).toEqual([
      "correct_option: Option D is empty. Choose an option that has text.",
    ]);
  });

  it("refuses a gap between options and repeated option texts", () => {
    expect(messages({ option_c: "", option_d: "6" })).toEqual([
      "option_d: Fill in option C first.",
    ]);
    expect(messages({ option_c: "3" })).toEqual([
      "option_c: Same as option A.",
    ]);
  });

  it("explains difficulty and status in terms of the file", () => {
    expect(messages({ difficulty: "extreme" })).toEqual([
      "difficulty: Use easy, medium or hard.",
    ]);
    expect(messages({ difficulty: "" })).toEqual([
      "difficulty: Use easy, medium or hard.",
    ]);
    const withStatus = validateTable(
      [
        [...header, "status"],
        [...row(), "archived"],
      ],
      catalog,
      none,
    );
    expect(withStatus.issues[0].message).toBe(
      "Use draft or published, or leave it empty for published.",
    );
  });

  it("reports one message per column and every bad column of a row", () => {
    const result = validateTable(
      [
        header,
        row({
          question: "",
          explanation: "",
          difficulty: "x",
          option_a: "x",
          option_b: "x",
        }),
      ],
      catalog,
      none,
    );
    expect(result.issues.map((i) => i.column).sort()).toEqual(
      ["difficulty", "explanation", "option_b", "question"].sort(),
    );
    expect(result.invalidRows).toBe(1);
  });
});

describe("validateTable: every problem in a row at once", () => {
  it("still reports option problems when difficulty is invalid", () => {
    const result = validateTable(
      [header, row({ difficulty: "x", option_c: "", option_d: "9" })],
      catalog,
      none,
    );
    expect(result.issues.map((i) => i.column).sort()).toEqual(
      ["difficulty", "option_d"].sort(),
    );
  });

  it("still reports option problems when the correct option is invalid", () => {
    const result = validateTable(
      [header, row({ correct_option: "Z", option_c: "4" })],
      catalog,
      none,
    );
    expect(result.issues.map((i) => i.column).sort()).toEqual(
      ["correct_option", "option_c"].sort(),
    );
  });

  it("does not invent an error for the stand-in value itself", () => {
    // Only difficulty is wrong: no second, made-up complaint about the options.
    const result = validateTable(
      [header, row({ difficulty: "x" })],
      catalog,
      none,
    );
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0].column).toBe("difficulty");
  });
});

describe("validateTable: duplicates", () => {
  it("flags a repeat inside the file, pointing at the first row", () => {
    const result = validateTable(
      [header, row(), row({ question: "  what is 2 + 2?  " })],
      catalog,
      none,
    );
    expect(result.valid).toHaveLength(1);
    expect(result.issues).toEqual([
      {
        row: 3,
        column: "question",
        message: "Same question as row 2 in this file.",
      },
    ]);
  });

  it("allows the same question in different chapters", () => {
    const result = validateTable(
      [header, row(), row({ chapter: "Percentages" })],
      catalog,
      none,
    );
    expect(result.valid).toHaveLength(2);
  });

  it("flags a question that is already stored in the chapter", () => {
    const existing: ExistingStems = new Map([
      [ALGEBRA, new Set(["what is 2 + 2?"])],
    ]);
    const result = validateTable([header, row()], catalog, existing);
    expect(result.valid).toEqual([]);
    expect(result.issues[0].message).toBe(
      "A question with this text already exists in this chapter.",
    );
  });

  it("does not let an invalid row hide a later valid copy of the same question", () => {
    const result = validateTable(
      [header, row({ explanation: "" }), row()],
      catalog,
      none,
    );
    expect(result.valid.map((r) => r.row)).toEqual([3]);
  });
});

describe("referencedChapterIds", () => {
  it("lists the chapters that resolve, once each", () => {
    const ids = referencedChapterIds(
      [
        header,
        row(),
        row({ question: "x" }),
        row({ chapter: "Percentages" }),
        row({ subject: "Nope" }),
      ],
      catalog,
    );
    expect([...ids].sort()).toEqual([ALGEBRA, PERCENT].sort());
  });

  it("is empty for an unusable header or no rows", () => {
    expect(referencedChapterIds([], catalog).size).toBe(0);
    expect(referencedChapterIds([["subject"]], catalog).size).toBe(0);
  });
});
