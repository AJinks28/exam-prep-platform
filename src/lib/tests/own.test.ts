import { describe, expect, it } from "vitest";
import {
  OWN_TEST_DAILY_LIMIT,
  ownTestsLeft,
  ownTestsLeftText,
  ownTestTitle,
  tooFewQuestionsMessage,
} from "@/lib/tests/own";

describe("ownTestsLeft", () => {
  it("is the limit less what was made, never below zero", () => {
    expect(OWN_TEST_DAILY_LIMIT).toBe(5);
    expect(ownTestsLeft(0)).toBe(5);
    expect(ownTestsLeft(2)).toBe(3);
    expect(ownTestsLeft(5)).toBe(0);
    expect(ownTestsLeft(9)).toBe(0);
    expect(ownTestsLeft(-1)).toBe(5);
  });
});

describe("ownTestsLeftText", () => {
  it("says how many are left, in the singular for one", () => {
    expect(ownTestsLeftText(0)).toBe(
      "You can make 5 more of your own tests now (5 in any 24 hours).",
    );
    expect(ownTestsLeftText(4)).toBe(
      "You can make 1 more of your own test now (5 in any 24 hours).",
    );
  });

  it("says when the next one is possible once the limit is reached", () => {
    expect(ownTestsLeftText(5)).toBe(
      "You have made 5 tests of your own in the last 24 hours. You can make another when the oldest of them is a day old.",
    );
    expect(ownTestsLeftText(7)).toBe(ownTestsLeftText(5));
  });
});

describe("ownTestTitle", () => {
  it("names what the test covers and its difficulty", () => {
    expect(
      ownTestTitle({ subjectName: null, chapterName: null, difficulty: null }),
    ).toBe("My test: All subjects");
    expect(
      ownTestTitle({
        subjectName: "Pharmacology I",
        chapterName: null,
        difficulty: null,
      }),
    ).toBe("My test: Pharmacology I");
    expect(
      ownTestTitle({
        subjectName: "Pharmacology I",
        chapterName: "Diuretics",
        difficulty: "hard",
      }),
    ).toBe("My test: Pharmacology I / Diuretics (hard)");
    expect(
      ownTestTitle({
        subjectName: null,
        chapterName: null,
        difficulty: "easy",
      }),
    ).toBe("My test: All subjects (easy)");
  });

  it("ignores a chapter that has no subject to belong to", () => {
    expect(
      ownTestTitle({
        subjectName: null,
        chapterName: "Diuretics",
        difficulty: null,
      }),
    ).toBe("My test: All subjects");
  });
});

describe("tooFewQuestionsMessage", () => {
  it("says how many match and how many are needed", () => {
    expect(tooFewQuestionsMessage(40, 125)).toBe(
      "Only 40 questions match these choices, and a test needs 125. Choose a wider subject, all chapters or any difficulty.",
    );
    expect(tooFewQuestionsMessage(1, 125)).toContain("Only 1 question matches");
    expect(tooFewQuestionsMessage(0, 125)).toContain("Only 0 questions match");
  });
});
