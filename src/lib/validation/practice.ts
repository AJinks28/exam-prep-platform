import { z } from "zod";
import { difficulties, optionKeys } from "@/lib/validation/questions";

// An empty form field means "not chosen".
const emptyToUndefined = (value: unknown) =>
  typeof value === "string" && value.trim() === "" ? undefined : value;

// The practice start form (section 11.2, DEC-84): a subject, a chapter of it or all
// its chapters, and an optional difficulty. There is no count: the session is every
// question that matches, so a subject must be chosen.
export const startPracticeSchema = z
  .object({
    subjectId: z.preprocess(emptyToUndefined, z.uuid().optional()),
    chapterId: z.preprocess(emptyToUndefined, z.uuid().optional()),
    difficulty: z.preprocess(emptyToUndefined, z.enum(difficulties).optional()),
  })
  // Checked on the whole form: a field that is absent is not checked on its own.
  .refine((form) => form.subjectId !== undefined, {
    path: ["subjectId"],
    message: "Choose a subject.",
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
