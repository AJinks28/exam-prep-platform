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

// Proposed limits, to be confirmed by the owner. The database only requires > 0.
export const testLimits = {
  durationMinutes: { min: 1, max: 300 },
  questionCount: { min: 1, max: 200 },
} as const;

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
  return `Only ${matching} published ${noun(matching)} this test, and it needs ${needed}. Add questions or lower the question count.`;
}

export type TestScope = {
  testType: TestType;
  subjectId: string | null;
  chapterId: string | null;
  difficulty: Difficulty | null;
};

export type MatchFilters = {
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
