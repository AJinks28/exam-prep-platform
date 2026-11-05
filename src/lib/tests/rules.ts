// Pure rules for the timed test page (section 11.3), kept apart from the page so
// they can be unit tested. What counts as expired, the grace period and the judging
// are decided by the database (migration 9); this file only turns what the server
// said into what the student sees.

// The deadline is the database's, and so is the clock the page counts down from.
// The page asks the server for its time and pairs the answer with the browser's
// monotonic timer (performance.now), which does not jump when the person's clock is
// changed. The answer is taken to have been read halfway through the round trip, so
// a slow connection or a page restored from the browser's history does not leave the
// countdown behind.
export type ClockAnchor = { serverMs: number; perfMs: number };

export function anchorFromRoundTrip(
  serverMs: number,
  sentPerfMs: number,
  receivedPerfMs: number,
): ClockAnchor {
  return { serverMs, perfMs: (sentPerfMs + receivedPerfMs) / 2 };
}

export function estimateServerNowMs(
  anchor: ClockAnchor,
  perfNowMs: number,
): number {
  return anchor.serverMs + (perfNowMs - anchor.perfMs);
}

export function remainingMs(
  deadlineMs: number,
  anchor: ClockAnchor,
  perfNowMs: number,
): number {
  return Math.max(0, deadlineMs - estimateServerNowMs(anchor, perfNowMs));
}

// m:ss below an hour, h:mm:ss from an hour up. Rounded up, so the clock shows 0:01
// until the last millisecond and 0:00 means the time is over.
export function formatClock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const two = (n: number) => String(n).padStart(2, "0");
  return hours > 0
    ? `${hours}:${two(minutes)}:${two(seconds)}`
    : `${minutes}:${two(seconds)}`;
}

type TimeWarning = "none" | "low" | "critical";

// Colour of the clock: the last five minutes, then the last minute.
export function timeWarning(ms: number): TimeWarning {
  if (ms <= 60_000) return "critical";
  if (ms <= 300_000) return "low";
  return "none";
}

export type NavigatorState =
  "not-visited" | "not-answered" | "answered" | "marked" | "answered-marked";

// The five navigator states (AC-TEST-04). "Not visited" is not stored: the page
// keeps it for the current load only.
export function navigatorState(question: {
  visited: boolean;
  answered: boolean;
  marked: boolean;
}): NavigatorState {
  if (question.answered && question.marked) return "answered-marked";
  if (question.marked) return "marked";
  if (question.answered) return "answered";
  return question.visited ? "not-answered" : "not-visited";
}

// A resumed attempt has no memory of what was looked at: a question that has an
// answer or a review mark must have been visited.
export function initiallyVisited(
  questions: readonly { answered: boolean; marked: boolean }[],
): boolean[] {
  return questions.map((q) => q.answered || q.marked);
}

// Milliseconds to wait before saving an answer again after a failed save: quick at first,
// then steady, never longer than ten seconds so a returning connection is noticed.
const RETRY_DELAYS_MS = [1000, 2000, 5000, 10_000] as const;
export function retryDelayMs(failures: number): number {
  const index = Math.min(Math.max(failures, 1), RETRY_DELAYS_MS.length) - 1;
  return RETRY_DELAYS_MS[index];
}

// "Mathematics / Algebra", "Physics", or "All subjects" for a mock test with no
// subject. Chapter and subject names are null when the row is hidden or absent.
export function testScopeLabel(scope: {
  subjectName: string | null;
  chapterName: string | null;
}): string {
  if (scope.subjectName && scope.chapterName) {
    return `${scope.subjectName} / ${scope.chapterName}`;
  }
  return scope.subjectName ?? scope.chapterName ?? "All subjects";
}

// What the submit confirmation tells the student.
export function answerSummary(
  answers: readonly { answered: boolean; marked: boolean }[],
) {
  const answered = answers.filter((a) => a.answered).length;
  return {
    answered,
    notAnswered: answers.length - answered,
    marked: answers.filter((a) => a.marked).length,
  };
}
