import { describe, expect, it } from "vitest";
import {
  accuracyPercent,
  answerState,
  DEFAULT_QUESTION_COUNT,
  firstUnansweredIndex,
  MAX_QUESTION_COUNT,
  normalizeCount,
  summarize,
} from "@/lib/practice/rules";
import {
  attemptIdSchema,
  bookmarkInputSchema,
  checkAnswerSchema,
  startPracticeSchema,
} from "@/lib/validation/practice";

describe("normalizeCount", () => {
  it("uses the default of 10 when nothing usable is given", () => {
    expect(DEFAULT_QUESTION_COUNT).toBe(10);
    for (const raw of [undefined, null, "", "  ", "abc", "NaN", "Infinity"]) {
      expect(normalizeCount(raw)).toBe(10);
    }
  });

  it("keeps a valid number", () => {
    expect(normalizeCount("1")).toBe(1);
    expect(normalizeCount("25")).toBe(25);
    expect(normalizeCount("50")).toBe(50);
  });

  it("brings a number into 1 to 50", () => {
    expect(MAX_QUESTION_COUNT).toBe(50);
    expect(normalizeCount("0")).toBe(1);
    expect(normalizeCount("-5")).toBe(1);
    expect(normalizeCount("51")).toBe(50);
    expect(normalizeCount("100000")).toBe(50);
  });

  it("rounds to a whole number", () => {
    expect(normalizeCount("7.4")).toBe(7);
    expect(normalizeCount("7.6")).toBe(8);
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

describe("summarize", () => {
  it("counts correct, incorrect and skipped, and applies the accuracy formula", () => {
    const result = summarize([
      { selected: "A", isCorrect: true },
      { selected: "B", isCorrect: true },
      { selected: "C", isCorrect: false },
      { selected: null, isCorrect: null },
      { selected: null, isCorrect: null },
    ]);
    expect(result).toEqual({
      total: 5,
      answered: 3,
      correct: 2,
      incorrect: 1,
      skipped: 2,
      accuracy: 66.7,
    });
  });

  it("does not count skipped questions in the accuracy", () => {
    const result = summarize([
      { selected: "A", isCorrect: true },
      { selected: null, isCorrect: null },
    ]);
    expect(result.accuracy).toBe(100);
    expect(result.skipped).toBe(1);
  });

  it("handles an empty session and an untouched one", () => {
    expect(summarize([])).toMatchObject({ total: 0, skipped: 0, accuracy: 0 });
    expect(summarize([{ selected: null, isCorrect: null }])).toMatchObject({
      answered: 0,
      skipped: 1,
      accuracy: 0,
    });
  });

  it("always adds up: correct + incorrect + skipped = total", () => {
    const answers = [
      { selected: "A", isCorrect: true },
      { selected: "B", isCorrect: false },
      { selected: null, isCorrect: null },
      { selected: "C", isCorrect: false },
    ];
    const r = summarize(answers);
    expect(r.correct + r.incorrect + r.skipped).toBe(r.total);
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
  it("accepts an empty form as random practice of 10", () => {
    expect(
      startPracticeSchema.parse({
        subjectId: "",
        chapterId: "",
        difficulty: "",
        count: "",
      }),
    ).toEqual({
      subjectId: undefined,
      chapterId: undefined,
      difficulty: undefined,
      count: 10,
    });
  });

  it("reads chosen values and clamps the count", () => {
    expect(
      startPracticeSchema.parse({
        subjectId: id,
        chapterId: id,
        difficulty: "hard",
        count: "999",
      }),
    ).toEqual({ subjectId: id, chapterId: id, difficulty: "hard", count: 50 });
  });

  it("treats missing fields like empty ones", () => {
    expect(startPracticeSchema.parse({})).toMatchObject({ count: 10 });
  });

  it("rejects an id that is not a uuid and an unknown difficulty", () => {
    expect(
      startPracticeSchema.safeParse({ subjectId: "1; drop table" }).success,
    ).toBe(false);
    expect(
      startPracticeSchema.safeParse({ difficulty: "extreme" }).success,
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
