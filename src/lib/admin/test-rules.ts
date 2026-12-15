// Rules for admin-created tests (AC-ADM-05). Pure, so the decisions are tested.
import type { difficulties } from "@/lib/validation/questions";

type Difficulty = (typeof difficulties)[number];

export const testTypes = ["chapter", "subject", "mock"] as const;
export type TestType = (typeof testTypes)[number];

export const testTypeLabels: Record<TestType, string> = {
  chapter: "Chapter test",
  subject: "Subject test",
  mock: "Mock test",
};

// A previous year paper is a chapter test on a chapter of the previous-year subject
// (DEC-81), so the type alone does not say what a test is.
export const PREVIOUS_YEAR_LABEL = "Previous year paper";

export function isPaper(test: {
  test_type: TestType;
  subjects: { is_previous_year: boolean } | null;
}): boolean {
  return (
    test.test_type === "chapter" && test.subjects?.is_previous_year === true
  );
}

export function testKindLabel(testType: TestType, paper: boolean): string {
  return paper ? PREVIOUS_YEAR_LABEL : testTypeLabels[testType];
}

// The papers first by year, newest first ("GPAT 2021" before "GPAT 2020" before
// "GPAT 1999"): the titles are compared as text with their numbers read as numbers.
export function newestPaperFirst<T extends { title: string }>(
  papers: readonly T[],
): T[] {
  return [...papers].sort((a, b) =>
    b.title.localeCompare(a.title, "en", { numeric: true }),
  );
}

// A test can go live only when enough published questions match it. The same
// check runs again when a student starts the test, because questions can be
// unpublished later.
export function canPublish(matching: number, needed: number): boolean {
  return needed > 0 && matching >= needed;
}

// The message for a refused publish, or null when publishing is allowed.
export function publishBlockedMessage(
  matching: number,
  needed: number,
): string | null {
  if (canPublish(matching, needed)) return null;
  const noun = (n: number) =>
    n === 1 ? "question matches" : "questions match";
  return `Only ${matching} published ${noun(matching)} this test, and it needs ${needed}. Add questions or choose a wider scope.`;
}

export type TestScope = {
  testType: TestType;
  subjectId: string | null;
  chapterId: string | null;
  difficulty: Difficulty | null;
};

type MatchFilters = {
  subjectId: string | null;
  chapterId: string | null;
  difficulty: Difficulty | null;
};

// Which filters decide the questions a test draws from, on top of "published, in
// an active subject and chapter" (the rule start_practice_attempt uses). A chapter
// implies its subject, so a chapter test filters on the chapter only. Null while
// the scope is incomplete: there is nothing to count yet.
export function matchFilters(scope: TestScope): MatchFilters | null {
  const { difficulty } = scope;
  switch (scope.testType) {
    case "chapter":
      return scope.chapterId
        ? { subjectId: null, chapterId: scope.chapterId, difficulty }
        : null;
    case "subject":
      return scope.subjectId
        ? { subjectId: scope.subjectId, chapterId: null, difficulty }
        : null;
    case "mock":
      // No subject means the whole question bank.
      return { subjectId: scope.subjectId, chapterId: null, difficulty };
  }
}
