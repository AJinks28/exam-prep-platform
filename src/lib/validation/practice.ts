import { z } from "zod";
import { normalizeCount } from "@/lib/practice/rules";
import { difficulties, optionKeys } from "@/lib/validation/questions";

// An empty form field means "not chosen".
const emptyToUndefined = (value: unknown) =>
  typeof value === "string" && value.trim() === "" ? undefined : value;

// The practice start form (section 11.2): a subject, a chapter or neither, an
// optional difficulty, and a question count that is always brought into range.
export const startPracticeSchema = z.object({
  subjectId: z.preprocess(emptyToUndefined, z.uuid().optional()),
  chapterId: z.preprocess(emptyToUndefined, z.uuid().optional()),
  difficulty: z.preprocess(emptyToUndefined, z.enum(difficulties).optional()),
  count: z
    .string()
    .optional()
    .transform((value) => normalizeCount(value)),
});

export const checkAnswerSchema = z.object({
  attemptId: z.uuid(),
  questionId: z.uuid(),
  selected: z.enum(optionKeys),
});

export const attemptIdSchema = z.uuid();

export const bookmarkInputSchema = z.object({
  questionId: z.uuid(),
  saved: z.boolean(),
});
