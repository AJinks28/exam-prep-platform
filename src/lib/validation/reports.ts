import { z } from "zod";

// Browsers send a textarea's line breaks as CRLF. Store plain LF, so the 1000
// character limit (which the database checks too) counts a break once.
const multiline = z
  .string()
  .transform((value) => value.replace(/\r\n?/g, "\n"));

export const REASON_MAX = 1000;

// A student's report of a faulty question (AC-TEST-08): a short reason.
export const reportQuestionSchema = z.object({
  questionId: z.uuid(),
  reason: multiline.pipe(
    z
      .string()
      .trim()
      .min(1, "Tell us what is wrong with this question.")
      .max(REASON_MAX, `Use at most ${REASON_MAX} characters.`),
  ),
});

// What an admin does with an open report.
export const reportDecisionSchema = z.object({
  id: z.uuid(),
  decision: z.enum(["resolved", "dismissed"]),
});

export const reportStatusFilterSchema = z.enum([
  "open",
  "resolved",
  "dismissed",
]);
