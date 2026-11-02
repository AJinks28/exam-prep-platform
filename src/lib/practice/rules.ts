// Pure rules for practice mode (section 11.2, formulas in section 8), kept apart
// from the pages so they can be unit tested. The counts the database stores when a
// session is finished (migration 7) follow the same definitions.

export const DEFAULT_QUESTION_COUNT = 10;
export const MAX_QUESTION_COUNT = 50;

// How many questions a session should have, from what the form sent. Anything that
// is not a whole number falls back to the default; a number is kept in 1 to 50.
export function normalizeCount(raw: string | undefined | null): number {
  if (raw === undefined || raw === null || raw.trim() === "") {
    return DEFAULT_QUESTION_COUNT;
  }
  const value = Number(raw);
  if (!Number.isFinite(value)) return DEFAULT_QUESTION_COUNT;
  return Math.min(MAX_QUESTION_COUNT, Math.max(1, Math.round(value)));
}

// Accuracy % = correct / (correct + incorrect) x 100, ignoring skipped and
// unanswered questions (section 8). 0 when nothing was answered. One decimal.
export function accuracyPercent(correct: number, incorrect: number): number {
  const answered = correct + incorrect;
  if (answered <= 0) return 0;
  return Math.round((correct / answered) * 1000) / 10;
}

export type AnswerState = "unanswered" | "correct" | "incorrect";

// A question's state from what is known of its answer.
export function answerState(answer: {
  selected: string | null;
  isCorrect: boolean | null;
}): AnswerState {
  if (answer.selected === null) return "unanswered";
  return answer.isCorrect ? "correct" : "incorrect";
}

export type PracticeSummary = {
  total: number;
  answered: number;
  correct: number;
  incorrect: number;
  skipped: number;
  accuracy: number;
};

// Totals for a list of questions. Skipped means never answered, which is also how
// the database counts it when the session is finished.
export function summarize(
  answers: readonly { selected: string | null; isCorrect: boolean | null }[],
): PracticeSummary {
  let correct = 0;
  let incorrect = 0;
  for (const answer of answers) {
    const state = answerState(answer);
    if (state === "correct") correct += 1;
    if (state === "incorrect") incorrect += 1;
  }
  const answered = correct + incorrect;
  return {
    total: answers.length,
    answered,
    correct,
    incorrect,
    skipped: answers.length - answered,
    accuracy: accuracyPercent(correct, incorrect),
  };
}

// Where to open a resumed session: the first question not yet answered, or the
// first one if everything is answered.
export function firstUnansweredIndex(
  answers: readonly { selected: string | null }[],
): number {
  const index = answers.findIndex((answer) => answer.selected === null);
  return index === -1 ? 0 : index;
}
