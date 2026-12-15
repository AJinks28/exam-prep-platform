import { z } from "zod";
import { marksFor, maxMarks } from "@/lib/tests/gpat";

// What the admin overview shows (W4-06, DEC-65): the shape of the one SQL function that
// computes every figure, checked on arrival, and how three kinds of value are worded.

const count = z.number().int().min(0);

export const adminDashboardSchema = z.object({
  registered_students: count,
  paid_students: count,
  active_students: count,
  // Money is integer paise (DEC-09); shown in rupees by formatRupees.
  revenue_paise: count,
  questions_attempted: count,
  correct: count,
  incorrect: count,
  tests: z.array(
    z.object({
      // Any uuid the database holds, not only random (version 4) ones.
      id: z.guid(),
      title: z.string(),
      is_published: z.boolean(),
      attempts: count,
      timed_out: count,
      // Null for a test nobody has finished (or handed in): nothing to average. The
      // three averages are what the marking rule needs (DEC-80): the function does not
      // know the rule, averageMarksText applies it.
      avg_correct: z.number().min(0).nullable(),
      avg_incorrect: z.number().min(0).nullable(),
      avg_questions: z.number().min(0).nullable(),
      avg_seconds: z.number().nullable(),
    }),
  ),
});

export type AdminDashboard = z.infer<typeof adminDashboardSchema>;

// "12 min 30 s", "1 h 5 min", "45 s". A dash when there is nothing to average.
export function formatSeconds(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return "-";
  const total = Math.round(seconds);
  if (total < 60) return `${total} s`;
  if (total < 3600) {
    const minutes = Math.floor(total / 60);
    const rest = total % 60;
    return rest === 0 ? `${minutes} min` : `${minutes} min ${rest} s`;
  }
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  return minutes === 0 ? `${hours} h` : `${hours} h ${minutes} min`;
}

const oneDecimal = (value: number) =>
  (Math.round(value * 10) / 10).toLocaleString("en-IN");

// "212.5 of 500": the mean marks of a test's finished attempts and the most they could
// score, by the GPAT rule (DEC-73, DEC-80). Marks are a linear function of the counts, so
// the rule applied to the mean counts is the mean of the attempts' marks. One decimal,
// without a trailing ".0"; it can be negative. A dash when there is nothing to average.
export function averageMarksText(
  avgCorrect: number | null,
  avgIncorrect: number | null,
  avgQuestions: number | null,
): string {
  if (avgCorrect === null || avgIncorrect === null || avgQuestions === null)
    return "-";
  if (![avgCorrect, avgIncorrect, avgQuestions].every(Number.isFinite))
    return "-";
  return `${oneDecimal(marksFor(avgCorrect, avgIncorrect))} of ${oneDecimal(maxMarks(avgQuestions))}`;
}

// "3 attempts (1 timed out)", "1 attempt", "No attempts yet".
export function attemptsText(attempts: number, timedOut: number): string {
  if (attempts === 0) return "No attempts yet";
  const base = `${attempts.toLocaleString("en-IN")} attempt${attempts === 1 ? "" : "s"}`;
  return timedOut > 0
    ? `${base} (${timedOut.toLocaleString("en-IN")} timed out)`
    : base;
}

// The most tests the function returns (the ones with the most attempts first). Said on the
// page when it is reached, so a missing test is not a mystery.
export const TEST_LIMIT = 200;

export function testsCapNote(listed: number): string | null {
  return listed >= TEST_LIMIT
    ? `Showing the ${TEST_LIMIT} tests with the most attempts.`
    : null;
}
