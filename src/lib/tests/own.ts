// A student's own test (item 5 of the client's revision list, DEC-82): the student picks
// a scope and a difficulty and gets a test of the GPAT pattern drawn at random, taken
// once. Pure, so the rules are tested; the database function start_own_test is given
// these numbers and enforces them.

// How many own tests a student may make in any 24 hours. Each one shows 125 questions
// with their answers and explanations when it ends, so without a limit one account could
// collect the answer key of the whole bank; nobody sits more than a few 3-hour tests a day.
export const OWN_TEST_DAILY_LIMIT = 5;

// The window the limit counts over, for the page's own count (the database counts again).
export const OWN_TEST_WINDOW_MS = 24 * 60 * 60 * 1000;

export function ownTestsLeft(madeInWindow: number): number {
  return Math.max(0, OWN_TEST_DAILY_LIMIT - Math.max(0, madeInWindow));
}

// "You can make 3 more of your own tests in the next 24 hours." and its two edges.
export function ownTestsLeftText(madeInWindow: number): string {
  const left = ownTestsLeft(madeInWindow);
  if (left === 0) {
    return `You have made ${OWN_TEST_DAILY_LIMIT} tests of your own in the last 24 hours. You can make another when the oldest of them is a day old.`;
  }
  return `You can make ${left} more of your own test${left === 1 ? "" : "s"} now (${OWN_TEST_DAILY_LIMIT} in any 24 hours).`;
}

// The title the test is stored and listed under: "My test: Pharmacology I / Diuretics
// (hard)", "My test: All subjects". The names come from the database, looked up by the
// server from the ids the student chose.
export function ownTestTitle(scope: {
  subjectName: string | null;
  chapterName: string | null;
  difficulty: string | null;
}): string {
  const covers = scope.subjectName
    ? scope.chapterName
      ? `${scope.subjectName} / ${scope.chapterName}`
      : scope.subjectName
    : "All subjects";
  return `My test: ${covers}${scope.difficulty ? ` (${scope.difficulty})` : ""}`;
}

// The refusal when too few questions match the choices.
export function tooFewQuestionsMessage(
  matching: number,
  needed: number,
): string {
  const noun = matching === 1 ? "question matches" : "questions match";
  return `Only ${matching.toLocaleString("en-IN")} ${noun} these choices, and a test needs ${needed}. Choose a wider subject, all chapters or any difficulty.`;
}
