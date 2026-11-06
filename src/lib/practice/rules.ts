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
  const percent = Math.round((correct / answered) * 1000) / 10;
  // One wrong answer in two thousand is 99.95%: rounded it would read 100%, which
  // says "all correct". Only a perfect score shows 100.
  return incorrect > 0 && percent >= 100 ? 99.9 : percent;
}

type AnswerState = "unanswered" | "correct" | "incorrect";

// A question's state from what is known of its answer.
export function answerState(answer: {
  selected: string | null;
  isCorrect: boolean | null;
}): AnswerState {
  if (answer.selected === null) return "unanswered";
  return answer.isCorrect ? "correct" : "incorrect";
}

// An admin can correct an answer key after a student has answered. The answer was
// judged against the key as it was then (and the session's counts were fixed from
// that), while the key shown now is the current one. They disagree when judging the
// stored answer against today's key gives the opposite result.
export function keyChangedSince(reveal: {
  selected: string;
  isCorrect: boolean;
  correctOption: string;
}): boolean {
  return reveal.isCorrect !== (reveal.selected === reveal.correctOption);
}

// Where to open a resumed session: the first question not yet answered, or the
// first one if everything is answered.
export function firstUnansweredIndex(
  answers: readonly { selected: string | null }[],
): number {
  const index = answers.findIndex((answer) => answer.selected === null);
  return index === -1 ? 0 : index;
}
