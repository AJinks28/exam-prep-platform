import { describe, expect, it } from "vitest";
import {
  canPublish,
  isPaper,
  matchFilters,
  newestPaperFirst,
  PREVIOUS_YEAR_LABEL,
  publishBlockedMessage,
  testKindLabel,
  type TestScope,
} from "@/lib/admin/test-rules";

describe("canPublish", () => {
  it("allows publishing when exactly enough or more questions match", () => {
    expect(canPublish(30, 30)).toBe(true);
    expect(canPublish(31, 30)).toBe(true);
  });

  it("blocks publishing one question short, and with none", () => {
    expect(canPublish(29, 30)).toBe(false);
    expect(canPublish(0, 1)).toBe(false);
  });

  it("never allows a test that needs no questions", () => {
    expect(canPublish(10, 0)).toBe(false);
    expect(canPublish(0, 0)).toBe(false);
  });
});

describe("publishBlockedMessage", () => {
  it("is null when publishing is allowed", () => {
    expect(publishBlockedMessage(30, 30)).toBeNull();
  });

  it("says how many match and how many are needed", () => {
    expect(publishBlockedMessage(12, 30)).toBe(
      "Only 12 published questions match this test, and it needs 30. Add questions or choose a wider scope.",
    );
  });

  it("uses the singular for one question", () => {
    expect(publishBlockedMessage(1, 30)).toContain(
      "Only 1 published question matches",
    );
  });
});

describe("matchFilters", () => {
  const scope = (over: Partial<TestScope>): TestScope => ({
    testType: "subject",
    subjectId: "s1",
    chapterId: "c1",
    difficulty: null,
    ...over,
  });

  it("filters a chapter test on its chapter only", () => {
    expect(matchFilters(scope({ testType: "chapter" }))).toEqual({
      subjectId: null,
      chapterId: "c1",
      difficulty: null,
    });
  });

  it("filters a subject test on its subject and ignores a stale chapter", () => {
    expect(matchFilters(scope({ testType: "subject" }))).toEqual({
      subjectId: "s1",
      chapterId: null,
      difficulty: null,
    });
  });

  it("lets a mock test span one subject or the whole bank", () => {
    expect(matchFilters(scope({ testType: "mock" }))).toEqual({
      subjectId: "s1",
      chapterId: null,
      difficulty: null,
    });
    expect(matchFilters(scope({ testType: "mock", subjectId: null }))).toEqual({
      subjectId: null,
      chapterId: null,
      difficulty: null,
    });
  });

  it("carries the difficulty through", () => {
    expect(
      matchFilters(scope({ testType: "mock", difficulty: "hard" })),
    ).toMatchObject({ difficulty: "hard" });
  });

  it("is null while the scope is incomplete", () => {
    expect(
      matchFilters(scope({ testType: "chapter", chapterId: null })),
    ).toBeNull();
    expect(
      matchFilters(scope({ testType: "subject", subjectId: null })),
    ).toBeNull();
  });
});

// A previous year paper is a chapter test on a chapter of the previous-year subject
// (DEC-81).
describe("isPaper", () => {
  const paperSubject = { is_previous_year: true };
  const subject = { is_previous_year: false };

  it("is a chapter test of the previous-year subject, and nothing else", () => {
    expect(isPaper({ test_type: "chapter", subjects: paperSubject })).toBe(
      true,
    );
    expect(isPaper({ test_type: "chapter", subjects: subject })).toBe(false);
    // The start function draws nothing for these two, and they are not papers.
    expect(isPaper({ test_type: "subject", subjects: paperSubject })).toBe(
      false,
    );
    expect(isPaper({ test_type: "mock", subjects: paperSubject })).toBe(false);
    expect(isPaper({ test_type: "mock", subjects: null })).toBe(false);
  });
});

describe("testKindLabel", () => {
  it("names a paper as a paper and every other test by its type", () => {
    expect(testKindLabel("chapter", true)).toBe(PREVIOUS_YEAR_LABEL);
    expect(testKindLabel("chapter", false)).toBe("Chapter test");
    expect(testKindLabel("subject", false)).toBe("Subject test");
    expect(testKindLabel("mock", false)).toBe("Mock test");
  });
});

describe("newestPaperFirst", () => {
  it("orders the papers by the year in their title, newest first", () => {
    const papers = ["GPAT 1999", "GPAT 2021", "GPAT 1988", "GPAT 2010"].map(
      (title) => ({ title }),
    );
    expect(newestPaperFirst(papers).map((p) => p.title)).toEqual([
      "GPAT 2021",
      "GPAT 2010",
      "GPAT 1999",
      "GPAT 1988",
    ]);
  });

  it("reads the numbers as numbers and leaves the list it was given alone", () => {
    const papers = [{ title: "Paper 9" }, { title: "Paper 10" }];
    expect(newestPaperFirst(papers).map((p) => p.title)).toEqual([
      "Paper 10",
      "Paper 9",
    ]);
    expect(papers.map((p) => p.title)).toEqual(["Paper 9", "Paper 10"]);
  });
});
