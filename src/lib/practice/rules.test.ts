import { describe, expect, it } from "vitest";
import {
  accuracyPercent,
  answerState,
  firstUnansweredIndex,
  keyChangedSince,
  PRACTICE_QUESTION_LIMIT,
} from "@/lib/practice/rules";
import {
  attemptIdSchema,
  bookmarkInputSchema,
  checkAnswerSchema,
  startPracticeSchema,
} from "@/lib/validation/practice";

describe("PRACTICE_QUESTION_LIMIT", () => {
  it("holds the largest subject of the bank, inside what the database accepts", () => {
    // About 2,000 questions in the largest subject; the function takes up to 5,000.
    expect(PRACTICE_QUESTION_LIMIT).toBeGreaterThanOrEqual(2000);
    expect(PRACTICE_QUESTION_LIMIT).toBeLessThanOrEqual(5000);
  });
});

describe("accuracyPercent (section 8)", () => {
  it("is correct / (correct + incorrect) x 100", () => {
    expect(accuracyPercent(1, 1)).toBe(50);
    expect(accuracyPercent(3, 1)).toBe(75);
    expect(accuracyPercent(5, 0)).toBe(100);
    expect(accuracyPercent(0, 4)).toBe(0);
  });

  it("is 0 when nothing was answered", () => {
    expect(accuracyPercent(0, 0)).toBe(0);
  });

  it("shows 100 only for a perfect score, not for one wrong answer in thousands", () => {
    expect(accuracyPercent(1999, 1)).toBe(99.9);
    expect(accuracyPercent(2000, 0)).toBe(100);
  });

  it("rounds to one decimal", () => {
    expect(accuracyPercent(2, 1)).toBe(66.7);
    expect(accuracyPercent(1, 2)).toBe(33.3);
  });
});

describe("answerState", () => {
  it("tells the three states apart", () => {
    expect(answerState({ selected: null, isCorrect: null })).toBe("unanswered");
    expect(answerState({ selected: "A", isCorrect: true })).toBe("correct");
    expect(answerState({ selected: "B", isCorrect: false })).toBe("incorrect");
  });

  it("never calls an answered question unanswered, even if judging is missing", () => {
    expect(answerState({ selected: "A", isCorrect: null })).toBe("incorrect");
  });
});

describe("keyChangedSince", () => {
  it("is false while the stored judgement and today's key agree", () => {
    expect(
      keyChangedSince({ selected: "A", isCorrect: true, correctOption: "A" }),
    ).toBe(false);
    expect(
      keyChangedSince({ selected: "B", isCorrect: false, correctOption: "A" }),
    ).toBe(false);
  });

  it("is true when the key was corrected after the answer was judged", () => {
    // Judged wrong against key A; the key is now B and the student had answered B.
    expect(
      keyChangedSince({ selected: "B", isCorrect: false, correctOption: "B" }),
    ).toBe(true);
    // Judged right against key A; the key is now B.
    expect(
      keyChangedSince({ selected: "A", isCorrect: true, correctOption: "B" }),
    ).toBe(true);
  });
});

describe("firstUnansweredIndex", () => {
  it("opens a resumed session at the first unanswered question", () => {
    expect(
      firstUnansweredIndex([
        { selected: "A" },
        { selected: "B" },
        { selected: null },
      ]),
    ).toBe(2);
    expect(
      firstUnansweredIndex([
        { selected: "A" },
        { selected: null },
        { selected: null },
      ]),
    ).toBe(1);
  });

  it("opens at the start when everything is answered or the list is empty", () => {
    expect(firstUnansweredIndex([{ selected: "A" }, { selected: "B" }])).toBe(
      0,
    );
    expect(firstUnansweredIndex([])).toBe(0);
  });
});

const id = "0fdce553-9add-4088-8a7a-68634290acff";

describe("startPracticeSchema", () => {
  it("needs a subject: an empty form, or one with only a chapter, is refused", () => {
    expect(
      startPracticeSchema.safeParse({
        subjectId: "",
        chapterId: "",
        difficulty: "",
      }).success,
    ).toBe(false);
    expect(startPracticeSchema.safeParse({}).success).toBe(false);
    expect(startPracticeSchema.safeParse({ chapterId: id }).success).toBe(
      false,
    );
  });

  it("reads the chosen subject, chapter and difficulty, and has no count", () => {
    expect(
      startPracticeSchema.parse({
        subjectId: id,
        chapterId: id,
        difficulty: "hard",
        count: "999",
      }),
    ).toEqual({ subjectId: id, chapterId: id, difficulty: "hard" });
    expect(startPracticeSchema.parse({ subjectId: id })).toEqual({
      subjectId: id,
      chapterId: undefined,
      difficulty: undefined,
    });
  });

  it("rejects an id that is not a uuid and an unknown difficulty", () => {
    expect(
      startPracticeSchema.safeParse({ subjectId: "1; drop table" }).success,
    ).toBe(false);
    expect(
      startPracticeSchema.safeParse({ subjectId: id, difficulty: "extreme" })
        .success,
    ).toBe(false);
  });
});

describe("checkAnswerSchema and attemptIdSchema", () => {
  it("needs two uuids and an option key A to E", () => {
    expect(
      checkAnswerSchema.safeParse({
        attemptId: id,
        questionId: id,
        selected: "C",
      }).success,
    ).toBe(true);
    for (const selected of ["F", "a", "", undefined, "AB"]) {
      expect(
        checkAnswerSchema.safeParse({ attemptId: id, questionId: id, selected })
          .success,
      ).toBe(false);
    }
    expect(
      checkAnswerSchema.safeParse({
        attemptId: "x",
        questionId: id,
        selected: "A",
      }).success,
    ).toBe(false);
  });

  it("accepts only a uuid as an attempt id", () => {
    expect(attemptIdSchema.safeParse(id).success).toBe(true);
    expect(attemptIdSchema.safeParse("../admin").success).toBe(false);
  });
});

describe("bookmarkInputSchema", () => {
  it("needs a question uuid and a true or false", () => {
    expect(
      bookmarkInputSchema.safeParse({ questionId: id, saved: true }).success,
    ).toBe(true);
    expect(
      bookmarkInputSchema.safeParse({ questionId: id, saved: false }).success,
    ).toBe(true);
    for (const input of [
      { questionId: "x", saved: true },
      { questionId: id, saved: "true" },
      { questionId: id },
      { saved: true },
      { questionId: id, saved: 1 },
    ]) {
      expect(bookmarkInputSchema.safeParse(input).success).toBe(false);
    }
  });
});
