import { z } from "zod";
import { testLimits, testTypes } from "@/lib/admin/test-rules";
import { difficulties, statuses } from "@/lib/validation/questions";

// An empty form field means "not chosen"; so does null (the live count sends it).
const emptyToUndefined = (value: unknown) =>
  value === null || (typeof value === "string" && value.trim() === "")
    ? undefined
    : value;

// A whole number from a text field. Number("") is 0 and Number("1e2") is 100, so
// the text is checked first rather than coerced.
function wholeNumber(
  label: string,
  limits: { readonly min: number; readonly max: number },
) {
  return (
    z
      .string({ error: `Enter the ${label}.` })
      .trim()
      .regex(/^\d+$/, `Enter the ${label} as a whole number.`)
      // 400 digits is Infinity, which zod reports as "Invalid input": clamp it so the
      // range message below is shown.
      .transform((digits) => Math.min(Number(digits), Number.MAX_SAFE_INTEGER))
      .pipe(
        z
          .number()
          .min(limits.min, `The ${label} must be at least ${limits.min}.`)
          .max(limits.max, `The ${label} must be at most ${limits.max}.`),
      )
  );
}

export const testFieldNames = [
  "title",
  "description",
  "testType",
  "subjectId",
  "chapterId",
  "durationMinutes",
  "questionCount",
  "difficulty",
  "status",
] as const;

// The fields that decide which questions a test draws from, for the live count
// on the form (it asks before anything is saved).
export const testScopeSchema = z
  .object({
    testType: z.enum(testTypes),
    subjectId: z.preprocess(emptyToUndefined, z.uuid().optional()),
    chapterId: z.preprocess(emptyToUndefined, z.uuid().optional()),
    difficulty: z.preprocess(emptyToUndefined, z.enum(difficulties).optional()),
  })
  .transform((data) => ({
    testType: data.testType,
    subjectId: data.subjectId ?? null,
    chapterId: data.chapterId ?? null,
    difficulty: data.difficulty ?? null,
  }));

// Scope follows the test type (the tests_scope_matches_type check in the
// database): a chapter test needs a subject and a chapter, a subject test needs
// a subject only, a mock test may name a subject (or none, meaning every
// subject). A field the type does not use is dropped, so a form that still
// carries a stale chapter cannot save one.
export const testSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, "Enter a title.")
      .max(120, "Use at most 120 characters."),
    // Empty means no description; stored as null.
    description: z
      .string()
      .transform((value) => value.replace(/\r\n?/g, "\n"))
      .pipe(
        z
          .string()
          .trim()
          .max(500, "Use at most 500 characters.")
          .transform((value) => (value === "" ? null : value)),
      ),
    testType: z.enum(testTypes, { error: "Choose a test type." }),
    subjectId: z.preprocess(emptyToUndefined, z.uuid().optional()),
    chapterId: z.preprocess(emptyToUndefined, z.uuid().optional()),
    durationMinutes: wholeNumber("duration", testLimits.durationMinutes),
    questionCount: wholeNumber("question count", testLimits.questionCount),
    // Empty means any difficulty; stored as null.
    difficulty: z.preprocess(emptyToUndefined, z.enum(difficulties).optional()),
    status: z.enum(statuses, { error: "Choose draft or published." }),
  })
  .check((ctx) => {
    const data = ctx.value;
    const issue = (path: string, message: string) =>
      ctx.issues.push({ code: "custom", message, path: [path], input: data });

    if (data.testType !== "mock" && !data.subjectId) {
      issue("subjectId", "Choose a subject.");
    }
    if (data.testType === "chapter" && !data.chapterId) {
      issue("chapterId", "Choose a chapter.");
    }
  })
  .transform((data) => ({
    title: data.title,
    description: data.description,
    testType: data.testType,
    subjectId: data.subjectId ?? null,
    chapterId: data.testType === "chapter" ? (data.chapterId ?? null) : null,
    durationMinutes: data.durationMinutes,
    questionCount: data.questionCount,
    difficulty: data.difficulty ?? null,
    isPublished: data.status === "published",
  }));

export type TestInput = z.output<typeof testSchema>;
