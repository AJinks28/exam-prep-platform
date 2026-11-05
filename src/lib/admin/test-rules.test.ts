import { describe, expect, it } from "vitest";
import {
  canPublish,
  matchFilters,
  publishBlockedMessage,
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
      "Only 12 published questions match this test, and it needs 30. Add questions or lower the question count.",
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
