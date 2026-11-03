import { describe, expect, it } from "vitest";
import {
  answerSummary,
  clockOffsetMs,
  formatClock,
  initiallyVisited,
  navigatorState,
  remainingMs,
  retryDelayMs,
  testScopeLabel,
  timeWarning,
} from "@/lib/tests/rules";

describe("remaining time", () => {
  it("counts down from the server's clock, not the client's", () => {
    // The client clock is 10 minutes fast; the server says it is 12:00:00.
    const serverNow = Date.parse("2026-11-10T12:00:00Z");
    const clientNow = serverNow + 600_000;
    const offset = clockOffsetMs(serverNow, clientNow);
    const deadline = Date.parse("2026-11-10T12:30:00Z");
    expect(remainingMs(deadline, clientNow, offset)).toBe(1_800_000);
    // 90 seconds later on the client's clock.
    expect(remainingMs(deadline, clientNow + 90_000, offset)).toBe(1_710_000);
  });

  it("is never negative", () => {
    expect(remainingMs(1000, 5000, 0)).toBe(0);
  });

  it("a refresh resumes with the right time: the same deadline gives the same remainder", () => {
    const deadline = 10_000_000;
    const first = remainingMs(
      deadline,
      1_000_000,
      clockOffsetMs(1_000_000, 1_000_000),
    );
    // Page reloaded 60 s later; the server's clock moved 60 s too.
    const second = remainingMs(deadline, 5, clockOffsetMs(1_060_000, 5));
    expect(first - second).toBe(60_000);
  });
});

describe("formatClock", () => {
  it("shows m:ss below an hour and h:mm:ss from an hour", () => {
    expect(formatClock(59 * 60_000 + 5_000)).toBe("59:05");
    expect(formatClock(3_600_000)).toBe("1:00:00");
    expect(formatClock(2 * 3_600_000 + 3 * 60_000 + 9_000)).toBe("2:03:09");
  });

  it("rounds up so 0:00 means the time is over", () => {
    expect(formatClock(1)).toBe("0:01");
    expect(formatClock(1000)).toBe("0:01");
    expect(formatClock(1001)).toBe("0:02");
    expect(formatClock(0)).toBe("0:00");
    expect(formatClock(-500)).toBe("0:00");
  });
});

describe("timeWarning", () => {
  it("is quiet, then low in the last five minutes, then critical in the last minute", () => {
    expect(timeWarning(300_001)).toBe("none");
    expect(timeWarning(300_000)).toBe("low");
    expect(timeWarning(60_001)).toBe("low");
    expect(timeWarning(60_000)).toBe("critical");
    expect(timeWarning(0)).toBe("critical");
  });
});

describe("navigatorState", () => {
  const s = (visited: boolean, answered: boolean, marked: boolean) =>
    navigatorState({ visited, answered, marked });

  it("tells all five states apart", () => {
    expect(s(false, false, false)).toBe("not-visited");
    expect(s(true, false, false)).toBe("not-answered");
    expect(s(true, true, false)).toBe("answered");
    expect(s(true, false, true)).toBe("marked");
    expect(s(true, true, true)).toBe("answered-marked");
  });

  it("an answer or a mark outranks 'not visited' (a resumed attempt)", () => {
    expect(s(false, true, false)).toBe("answered");
    expect(s(false, false, true)).toBe("marked");
    expect(s(false, true, true)).toBe("answered-marked");
  });
});

describe("initiallyVisited", () => {
  it("treats answered or marked questions as visited", () => {
    expect(
      initiallyVisited([
        { answered: false, marked: false },
        { answered: true, marked: false },
        { answered: false, marked: true },
        { answered: true, marked: true },
      ]),
    ).toEqual([false, true, true, true]);
  });
});

describe("retryDelayMs", () => {
  it("backs off and then stays at ten seconds", () => {
    expect([1, 2, 3, 4, 5, 50].map(retryDelayMs)).toEqual([
      1000, 2000, 5000, 10_000, 10_000, 10_000,
    ]);
  });

  it("treats zero or a negative count as the first failure", () => {
    expect(retryDelayMs(0)).toBe(1000);
    expect(retryDelayMs(-3)).toBe(1000);
  });
});

describe("testScopeLabel", () => {
  it("names the chapter under its subject, a subject alone, or every subject", () => {
    expect(
      testScopeLabel({ subjectName: "Maths", chapterName: "Algebra" }),
    ).toBe("Maths / Algebra");
    expect(testScopeLabel({ subjectName: "Physics", chapterName: null })).toBe(
      "Physics",
    );
    expect(testScopeLabel({ subjectName: null, chapterName: null })).toBe(
      "All subjects",
    );
  });
});

describe("answerSummary", () => {
  it("counts answered, not answered and marked questions", () => {
    expect(
      answerSummary([
        { answered: true, marked: false },
        { answered: false, marked: true },
        { answered: true, marked: true },
        { answered: false, marked: false },
      ]),
    ).toEqual({ answered: 2, notAnswered: 2, marked: 2 });
    expect(answerSummary([])).toEqual({
      answered: 0,
      notAnswered: 0,
      marked: 0,
    });
  });
});
