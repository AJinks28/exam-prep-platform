// The GPAT examination pattern, which every test follows (DEC-73, the client's request of
// 2026-11-19): 3 hours, 125 questions, +4 for a correct answer, -1 for an incorrect one,
// 0 for a skipped question, so a full test is out of 500. Pure, so the rule is tested.

export const GPAT = {
  durationMinutes: 180,
  questionCount: 125,
  correctMarks: 4,
  incorrectMarks: -1,
  skippedMarks: 0,
} as const;

// The marks of a finished test from its stored counts. Nothing is stored: the counts are
// the record, so an attempt made before this rule has marks too. It can be negative.
export function marksFor(correct: number, incorrect: number): number {
  return GPAT.correctMarks * correct + GPAT.incorrectMarks * incorrect;
}

// The most a test of this many questions can score (500 for the 125 of the pattern).
export function maxMarks(totalQuestions: number): number {
  return GPAT.correctMarks * totalQuestions;
}

// The marking rule in words, for the page that starts a test and the one that shows it.
export const MARKING_RULE =
  "+4 for each correct answer, -1 for each incorrect answer, 0 for a skipped question.";
