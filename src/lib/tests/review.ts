import { answerState, keyChangedSince } from "@/lib/practice/rules";

// The per-question review of a finished test (AC-TEST-06), put together from rows the
// page has already authorised: the student's attempt rows, the question text, and the
// answer key. Pure, so the joins and the flags are tested. The page reads the key only
// after the attempt is closed (AC-TEST-07).

type Row = {
  question_id: string;
  position: number;
  selected_option: string | null;
  marked_for_review: boolean;
  // Judged when the attempt was closed; null for a question never answered.
  is_correct: boolean | null;
};

type Question = {
  id: string;
  stem: string;
  // Null for a previous year question (DEC-81).
  difficulty: string | null;
  options: { key: string; text: string }[];
};

type Key = { question_id: string; correct_option: string; explanation: string };

export type ReviewItem = {
  id: string;
  position: number;
  stem: string;
  difficulty: string | null;
  options: { key: string; text: string }[];
  selected: string | null;
  correctOption: string;
  explanation: string;
  state: "correct" | "incorrect" | "unanswered";
  marked: boolean;
  // The key was corrected after the test was judged: the stored score is unchanged.
  keyChanged: boolean;
  bookmarked: boolean;
  // The student has an open report on this question.
  reported: boolean;
};

export function buildReview(input: {
  rows: readonly Row[];
  questions: readonly Question[];
  keys: readonly Key[];
  bookmarked: ReadonlySet<string>;
  reported: ReadonlySet<string>;
}): { items: ReviewItem[]; unavailable: number } {
  const questionById = new Map(input.questions.map((q) => [q.id, q]));
  const keyById = new Map(input.keys.map((k) => [k.question_id, k]));

  const items: ReviewItem[] = [];
  for (const row of [...input.rows].sort((a, b) => a.position - b.position)) {
    const question = questionById.get(row.question_id);
    const key = keyById.get(row.question_id);
    if (!question || !key) continue;
    items.push({
      id: question.id,
      position: row.position,
      stem: question.stem,
      difficulty: question.difficulty,
      options: question.options,
      selected: row.selected_option,
      correctOption: key.correct_option,
      explanation: key.explanation,
      state: answerState({
        selected: row.selected_option,
        isCorrect: row.is_correct,
      }),
      marked: row.marked_for_review,
      keyChanged:
        row.selected_option !== null &&
        keyChangedSince({
          selected: row.selected_option,
          isCorrect: row.is_correct === true,
          correctOption: key.correct_option,
        }),
      bookmarked: input.bookmarked.has(question.id),
      reported: input.reported.has(question.id),
    });
  }
  return { items, unavailable: input.rows.length - items.length };
}
