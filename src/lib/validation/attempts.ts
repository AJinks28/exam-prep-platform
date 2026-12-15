import { z } from "zod";
import { difficulties, optionKeys } from "@/lib/validation/questions";

// An empty form field means "not chosen".
const emptyToUndefined = (value: unknown) =>
  typeof value === "string" && value.trim() === "" ? undefined : value;

// The form of a student's own test (DEC-82): a subject, a chapter or neither, and an
// optional difficulty. The length and the time are the pattern's, never the form's.
export const ownTestSchema = z.object({
  subjectId: z.preprocess(emptyToUndefined, z.uuid().optional()),
  chapterId: z.preprocess(emptyToUndefined, z.uuid().optional()),
  difficulty: z.preprocess(emptyToUndefined, z.enum(difficulties).optional()),
});

// A null selection clears the answer (the student un-chooses it).
const selection = z.enum(optionKeys).nullable();

export const saveAnswerSchema = z.object({
  attemptId: z.uuid(),
  questionId: z.uuid(),
  selected: selection,
  marked: z.boolean(),
});

// The page's current answers, sent with the final submit so an answer whose save
// failed is not lost. One entry per question; 200 is the largest test (the limit
// in test-rules.ts).
export const submitTestSchema = z.object({
  attemptId: z.uuid(),
  answers: z
    .array(
      z.object({
        questionId: z.uuid(),
        selected: selection,
        marked: z.boolean(),
      }),
    )
    .max(200),
});
