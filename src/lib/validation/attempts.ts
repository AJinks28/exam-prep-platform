import { z } from "zod";
import { optionKeys } from "@/lib/validation/questions";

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
