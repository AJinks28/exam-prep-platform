import { questionSchema } from "@/lib/validation/questions";

// Columns of the upload file (section 13). `status` is optional: a question is
// imported as published unless the file says draft.
export const REQUIRED_COLUMNS = [
  "subject",
  "chapter",
  "question",
  "option_a",
  "option_b",
  "correct_option",
  "explanation",
  "difficulty",
] as const;
export const OPTIONAL_COLUMNS = [
  "option_c",
  "option_d",
  "option_e",
  "status",
] as const;
// The order of the downloadable template.
export const TEMPLATE_COLUMNS = [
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

type Column = (typeof TEMPLATE_COLUMNS)[number];

export type Catalog = {
  subjects: readonly { id: string; name: string }[];
  chapters: readonly { id: string; subjectId: string; name: string }[];
};

// Normalised stems of the questions already stored, by chapter.
export type ExistingStems = ReadonlyMap<string, ReadonlySet<string>>;

export type ImportRow = {
  // The row's number in the spreadsheet (the header is row 1).
  row: number;
  subjectId: string;
  chapterId: string;
  stem: string;
  options: { key: string; text: string }[];
  correct: string;
  explanation: string;
  difficulty: string;
  status: string;
};

export type RowIssue = { row: number; column: string | null; message: string };

export type ValidationResult = {
  // Set when the file cannot be used at all (no rows, a missing column).
  headerError?: string;
  ignoredColumns: string[];
  // Rows with any content (blank lines are not counted).
  total: number;
  valid: ImportRow[];
  issues: RowIssue[];
  invalidRows: number;
};

// "Option A", "option-a" and " OPTION_A " all mean option_a.
export function normalizeHeader(header: string): string {
  return header
    .replace(/^\uFEFF/, "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
}

// Names are matched ignoring case, surrounding spaces and repeated spaces (section
// 13). The same form is used to compare question texts.
export function normalizeName(name: string): string {
  return name.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();
}

type ColumnMap = {
  index: Partial<Record<Column, number>>;
  missing: string[];
  ignored: string[];
  duplicated: string[];
};

export function mapColumns(headerRow: readonly string[]): ColumnMap {
  const known = new Set<string>(TEMPLATE_COLUMNS);
  const index: Partial<Record<Column, number>> = {};
  const ignored: string[] = [];
  const duplicated: string[] = [];

  headerRow.forEach((cell, position) => {
    if (cell.trim() === "") return;
    const key = normalizeHeader(cell);
    if (!known.has(key)) {
      ignored.push(cell.trim());
    } else if (index[key as Column] !== undefined) {
      duplicated.push(key);
    } else {
      index[key as Column] = position;
    }
  });

  return {
    index,
    missing: REQUIRED_COLUMNS.filter((column) => index[column] === undefined),
    ignored,
    duplicated,
  };
}

type Lookup = {
  subjects: Map<string, { id: string; name: string } | "ambiguous">;
  chapters: Map<string, Map<string, string | "ambiguous">>;
};

// Two names that differ only by case cannot both exist (unique indexes), but the
// comparison here is JavaScript's, so a collision is reported instead of guessed.
function buildLookup(catalog: Catalog): Lookup {
  const subjects: Lookup["subjects"] = new Map();
  for (const subject of catalog.subjects) {
    const key = normalizeName(subject.name);
    subjects.set(key, subjects.has(key) ? "ambiguous" : subject);
  }
  const chapters: Lookup["chapters"] = new Map();
  for (const chapter of catalog.chapters) {
    const inSubject = chapters.get(chapter.subjectId) ?? new Map();
    const key = normalizeName(chapter.name);
    inSubject.set(key, inSubject.has(key) ? "ambiguous" : chapter.id);
    chapters.set(chapter.subjectId, inSubject);
  }
  return { subjects, chapters };
}

type Resolved =
  | { ok: true; subjectId: string; chapterId: string }
  | { ok: false; issues: { column: Column; message: string }[] };

function resolveNames(
  lookup: Lookup,
  subjectName: string,
  chapterName: string,
): Resolved {
  const issues: { column: Column; message: string }[] = [];

  let subject: { id: string; name: string } | undefined;
  if (subjectName === "") {
    issues.push({ column: "subject", message: "Enter the subject." });
  } else {
    const found = lookup.subjects.get(normalizeName(subjectName));
    if (found === "ambiguous") {
      issues.push({
        column: "subject",
        message: `More than one subject is called "${subjectName}" once capital letters are ignored.`,
      });
    } else if (!found) {
      issues.push({
        column: "subject",
        message: `Unknown subject "${subjectName}". Subjects are never created by an import, so add it first (capital letters do not matter).`,
      });
    } else {
      subject = found;
    }
  }

  let chapterId: string | undefined;
  if (chapterName === "") {
    issues.push({ column: "chapter", message: "Enter the chapter." });
  } else if (subject) {
    // Only checked once the subject is known: a wrong subject explains the rest.
    const found = lookup.chapters
      .get(subject.id)
      ?.get(normalizeName(chapterName));
    if (found === "ambiguous") {
      issues.push({
        column: "chapter",
        message: `More than one chapter of ${subject.name} is called "${chapterName}" once capital letters are ignored.`,
      });
    } else if (!found) {
      issues.push({
        column: "chapter",
        message: `Unknown chapter "${chapterName}" in ${subject.name}. Chapters are never created by an import, so add it first.`,
      });
    } else {
      chapterId = found;
    }
  }

  if (subject && chapterId)
    return { ok: true, subjectId: subject.id, chapterId };
  return { ok: false, issues };
}

const isBlankRow = (row: readonly string[]) =>
  row.every((cell) => cell.trim() === "");

// A function of the table's columns: the text of one named column in one row.
function reader(row: readonly string[], map: ColumnMap) {
  return (column: Column): string => {
    const position = map.index[column];
    return position === undefined ? "" : (row[position] ?? "").trim();
  };
}

// The chapters a file refers to, so the server only loads the stored questions it
// needs for the duplicate check. Empty when the header is unusable.
export function referencedChapterIds(
  table: readonly (readonly string[])[],
  catalog: Catalog,
): Set<string> {
  const ids = new Set<string>();
  if (table.length === 0) return ids;
  const map = mapColumns(table[0]);
  if (map.missing.length > 0 || map.duplicated.length > 0) return ids;

  const lookup = buildLookup(catalog);
  for (const row of table.slice(1)) {
    if (isBlankRow(row)) continue;
    const read = reader(row, map);
    const resolved = resolveNames(lookup, read("subject"), read("chapter"));
    if (resolved.ok) ids.add(resolved.chapterId);
  }
  return ids;
}

// Placeholder for the ids of a row whose subject or chapter did not resolve, so the
// rest of the row can still be checked by the same schema as the question form.
const NO_ID = "00000000-0000-4000-8000-000000000000";

const COLUMN_OF_FIELD: Record<string, Column> = {
  subjectId: "subject",
  chapterId: "chapter",
  stem: "question",
  optionA: "option_a",
  optionB: "option_b",
  optionC: "option_c",
  optionD: "option_d",
  optionE: "option_e",
  correct: "correct_option",
  explanation: "explanation",
  difficulty: "difficulty",
  status: "status",
};

// The form's messages talk about choosing from lists; a file has typed cells.
function messageForFile(field: string, message: string): string {
  if (field === "difficulty") return "Use easy, medium or hard.";
  if (field === "status") {
    return "Use draft or published, or leave it empty for published.";
  }
  if (field === "correct" && message === "Choose the correct option.") {
    return "Use A, B, C, D or E.";
  }
  return message;
}

type FormShape = Record<string, string>;
const ENUM_FIELDS = ["correct", "difficulty", "status"];

// The question form's schema, plus one thing a file needs. Zod skips the checks
// that compare options with each other (gaps, repeats, the correct option) when an
// enum field such as difficulty is invalid, so a typo there would hide the option
// problems until the next upload. Re-check with stand-in values for the invalid
// enum fields so every problem in a row is listed at once.
function checkRow(input: FormShape): {
  data?: Extract<
    ReturnType<typeof questionSchema.safeParse>,
    { success: true }
  >["data"];
  issues: { field: string; message: string }[];
} {
  const first = questionSchema.safeParse(input);
  if (first.success) return { data: first.data, issues: [] };

  const issues = first.error.issues.map((issue) => ({
    field: String(issue.path[0]),
    message: issue.message,
  }));
  const aborted = ENUM_FIELDS.filter((field) =>
    issues.some((issue) => issue.field === field),
  );
  if (aborted.length > 0) {
    const firstFilled = ["A", "B", "C", "D", "E"].find(
      (key) => input[`option${key}`] !== "",
    );
    const second = questionSchema.safeParse({
      ...input,
      correct: aborted.includes("correct")
        ? (firstFilled ?? "A")
        : input.correct,
      difficulty: aborted.includes("difficulty") ? "easy" : input.difficulty,
      status: aborted.includes("status") ? "published" : input.status,
    });
    if (!second.success) {
      for (const issue of second.error.issues) {
        const field = String(issue.path[0]);
        if (!aborted.includes(field))
          issues.push({ field, message: issue.message });
      }
    }
  }
  return { issues };
}

export function validateTable(
  table: readonly (readonly string[])[],
  catalog: Catalog,
  existing: ExistingStems,
): ValidationResult {
  const empty = {
    ignoredColumns: [],
    total: 0,
    valid: [],
    issues: [],
    invalidRows: 0,
  };
  if (table.length === 0)
    return { ...empty, headerError: "The file has no rows." };

  const map = mapColumns(table[0]);
  if (map.duplicated.length > 0) {
    return {
      ...empty,
      ignoredColumns: map.ignored,
      headerError: `The column ${[...new Set(map.duplicated)].join(", ")} appears more than once in the first row.`,
    };
  }
  if (map.missing.length > 0) {
    return {
      ...empty,
      ignoredColumns: map.ignored,
      headerError: `These columns are missing from the first row: ${map.missing.join(", ")}. Download the template to see the columns.`,
    };
  }

  const lookup = buildLookup(catalog);
  const result: ValidationResult = {
    ...empty,
    ignoredColumns: map.ignored,
    valid: [],
    issues: [],
  };
  const seenInFile = new Map<string, number>();

  table.slice(1).forEach((cells, offset) => {
    if (isBlankRow(cells)) return;
    const rowNumber = offset + 2;
    const read = reader(cells, map);
    result.total += 1;

    const issues: RowIssue[] = [];
    const resolved = resolveNames(lookup, read("subject"), read("chapter"));
    if (!resolved.ok) {
      for (const issue of resolved.issues) {
        issues.push({
          row: rowNumber,
          column: issue.column,
          message: issue.message,
        });
      }
    }

    // The same rules as the question form, applied to this row.
    const checked = checkRow({
      subjectId: resolved.ok ? resolved.subjectId : NO_ID,
      chapterId: resolved.ok ? resolved.chapterId : NO_ID,
      stem: read("question"),
      optionA: read("option_a"),
      optionB: read("option_b"),
      optionC: read("option_c"),
      optionD: read("option_d"),
      optionE: read("option_e"),
      correct: read("correct_option").toUpperCase(),
      explanation: read("explanation"),
      difficulty: read("difficulty").toLowerCase(),
      status: (read("status") || "published").toLowerCase(),
    });
    const reported = new Set<string>();
    for (const issue of checked.issues) {
      // Names were handled above; one message per column is enough.
      if (issue.field === "subjectId" || issue.field === "chapterId") continue;
      if (reported.has(issue.field)) continue;
      reported.add(issue.field);
      issues.push({
        row: rowNumber,
        column: COLUMN_OF_FIELD[issue.field] ?? null,
        message: messageForFile(issue.field, issue.message),
      });
    }

    const parsed = checked.data;
    if (issues.length === 0 && parsed && resolved.ok) {
      const key = `${resolved.chapterId}\u0000${normalizeName(parsed.stem)}`;
      const earlier = seenInFile.get(key);
      if (earlier !== undefined) {
        issues.push({
          row: rowNumber,
          column: "question",
          message: `Same question as row ${earlier} in this file.`,
        });
      } else if (
        existing.get(resolved.chapterId)?.has(normalizeName(parsed.stem))
      ) {
        issues.push({
          row: rowNumber,
          column: "question",
          message: "A question with this text already exists in this chapter.",
        });
      } else {
        seenInFile.set(key, rowNumber);
        result.valid.push({
          row: rowNumber,
          subjectId: resolved.subjectId,
          chapterId: resolved.chapterId,
          stem: parsed.stem,
          options: parsed.options,
          correct: parsed.correct,
          explanation: parsed.explanation,
          difficulty: parsed.difficulty,
          status: parsed.status,
        });
      }
    }

    if (issues.length > 0) {
      result.invalidRows += 1;
      result.issues.push(...issues);
    }
  });

  return result;
}
