import { formatDateIst } from "@/lib/format";
import { accuracyPercent } from "@/lib/practice/rules";

// Pure display rules for the student dashboard (section 11.5, formulas in section 8).

// Progress % = distinct questions answered at least once / all published questions.
// 0 when there are none; one decimal; never past 100 (the database counts both sides
// over the same set, this is only a guard for a display).
export function progressPercent(answered: number, total: number): number {
  if (total <= 0) return 0;
  if (answered >= total) return 100;
  // 2,999 of 3,000 is 99.97%: rounded it would read 100%, which says "finished".
  return Math.min(99.9, Math.round((answered / total) * 1000) / 10);
}

export function subscriptionLine(
  subscription: {
    state: "active" | "expired" | "none";
    ends_at: string | null;
  },
  now: Date = new Date(),
): { tone: "active" | "ended"; text: string } {
  if (subscription.state === "active" && subscription.ends_at) {
    return {
      tone: "active",
      text: `Active until ${formatDateIst(subscription.ends_at)}`,
    };
  }
  if (subscription.state === "expired" && subscription.ends_at) {
    // Not active, but not necessarily past: a cancelled plan still in date, or one
    // that has not started yet, has an end date in the future.
    if (new Date(subscription.ends_at) > now) {
      return { tone: "ended", text: "Your plan is not active" };
    }
    return {
      tone: "ended",
      text: `Your plan ended on ${formatDateIst(subscription.ends_at)}`,
    };
  }
  return { tone: "ended", text: "You do not have a plan yet" };
}

type FinishedAttempt = {
  id: string;
  mode: "practice" | "test";
  startedAt: string;
  correct: number;
  incorrect: number;
  total: number;
  testTitle: string | null;
};

type HistoryEntry = {
  id: string;
  label: string;
  date: string;
  answered: number;
  accuracy: number;
  // A test goes to its result, a practice session to its summary.
  href: string;
};

// What the history list shows for each finished attempt, in the order given. A test
// whose title the student can no longer read (unpublished) is "A test".
export function historyEntries(
  attempts: readonly FinishedAttempt[],
): HistoryEntry[] {
  return attempts.map((attempt) => ({
    id: attempt.id,
    label:
      attempt.mode === "practice"
        ? "Practice session"
        : (attempt.testTitle ?? "A test"),
    date: formatDateIst(attempt.startedAt),
    answered: attempt.correct + attempt.incorrect,
    accuracy: accuracyPercent(attempt.correct, attempt.incorrect),
    href:
      attempt.mode === "practice"
        ? `/practice/${attempt.id}`
        : `/results/${attempt.id}`,
  }));
}
