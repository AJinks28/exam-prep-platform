import { describe, expect, it } from "vitest";
import {
  adminDashboardSchema,
  attemptsText,
  averageMarksText,
  formatSeconds,
  TEST_LIMIT,
  testsCapNote,
} from "@/lib/admin/dashboard";

const ID = "3f2b8c1e-5d4a-4c7b-9e1f-0a1b2c3d4e5f";

describe("formatSeconds", () => {
  it("says seconds, minutes and hours the way a person reads a duration", () => {
    expect(formatSeconds(0)).toBe("0 s");
    expect(formatSeconds(45)).toBe("45 s");
    expect(formatSeconds(60)).toBe("1 min");
    expect(formatSeconds(750)).toBe("12 min 30 s");
    expect(formatSeconds(3600)).toBe("1 h");
    expect(formatSeconds(3900)).toBe("1 h 5 min");
    expect(formatSeconds(7325)).toBe("2 h 2 min");
  });

  it("rounds to whole seconds", () => {
    expect(formatSeconds(59.6)).toBe("1 min");
    expect(formatSeconds(0.4)).toBe("0 s");
  });

  it("shows a dash when there is nothing to average", () => {
    expect(formatSeconds(null)).toBe("-");
  });

  it("does not show a negative or broken duration", () => {
    expect(formatSeconds(-5)).toBe("-");
    expect(formatSeconds(Number.NaN)).toBe("-");
    expect(formatSeconds(Number.POSITIVE_INFINITY)).toBe("-");
  });
});

describe("averageMarksText", () => {
  it("applies the GPAT rule to the average counts: +4, -1, out of 4 a question", () => {
    // 60 right and 27.5 wrong of 125: 240 - 27.5 = 212.5 of 500.
    expect(averageMarksText(60, 27.5, 125)).toBe("212.5 of 500");
    expect(averageMarksText(125, 0, 125)).toBe("500 of 500");
    expect(averageMarksText(0, 0, 125)).toBe("0 of 500");
  });

  it("is the mean of the attempts' marks, not of their percentages", () => {
    // Three attempts of a 3-question test: 2 right 1 wrong (7), 1 right 1 wrong (3),
    // 0 right 2 wrong (-2). The mean is 8 / 3 = 2.7 of 12.
    expect(averageMarksText(1, 4 / 3, 3)).toBe("2.7 of 12");
  });

  it("can be negative, and counts a wrong answer against the marks", () => {
    expect(averageMarksText(0, 10, 125)).toBe("-10 of 500");
    expect(averageMarksText(10, 0, 125)).not.toBe(averageMarksText(10, 5, 125));
  });

  it("shows one decimal, drops a trailing .0 and groups thousands", () => {
    expect(averageMarksText(1.3333, 0, 3)).toBe("5.3 of 12");
    expect(averageMarksText(300, 0, 300.5)).toBe("1,200 of 1,202");
  });

  it("shows a dash when there is nothing to average", () => {
    expect(averageMarksText(null, null, null)).toBe("-");
    expect(averageMarksText(1, null, 3)).toBe("-");
    expect(averageMarksText(Number.NaN, 0, 3)).toBe("-");
  });
});

describe("adminDashboardSchema", () => {
  const test = {
    id: ID,
    title: "Subject sprint",
    is_published: true,
    attempts: 4,
    timed_out: 1,
    avg_correct: 60,
    avg_incorrect: 27.5,
    avg_questions: 125,
    avg_seconds: 750,
  };
  const stats = {
    registered_students: 120,
    paid_students: 80,
    active_students: 64,
    revenue_paise: 2_394_000,
    questions_attempted: 5400,
    correct: 3800,
    incorrect: 1400,
    tests: [test],
  };

  it("accepts what the database returns, with and without averages", () => {
    expect(adminDashboardSchema.parse(stats).revenue_paise).toBe(2_394_000);
    expect(
      adminDashboardSchema.safeParse({
        ...stats,
        tests: [
          {
            ...test,
            attempts: 0,
            timed_out: 0,
            avg_correct: null,
            avg_incorrect: null,
            avg_questions: null,
            avg_seconds: null,
          },
        ],
      }).success,
    ).toBe(true);
    expect(
      adminDashboardSchema.safeParse({ ...stats, tests: [] }).success,
    ).toBe(true);
  });

  // An id the database holds is an id, whatever its version: a hand-seeded
  // "a0000000-0000-0000-0000-000000000001" must not turn the overview into an error page.
  it("accepts a test id that is not a random (version 4) uuid", () => {
    expect(
      adminDashboardSchema.safeParse({
        ...stats,
        tests: [{ ...test, id: "a0000000-0000-0000-0000-000000000001" }],
      }).success,
    ).toBe(true);
  });

  it("refuses a shape it does not know, so a changed function is an error, not a page of zeros", () => {
    for (const bad of [
      null,
      {},
      { ...stats, revenue_paise: "2394000" },
      { ...stats, registered_students: -1 },
      { ...stats, correct: 1.5 },
      { ...stats, tests: [{ ...test, id: "x" }] },
      { ...stats, tests: [{ ...test, attempts: undefined }] },
      { ...stats, tests: [{ ...test, avg_seconds: "750" }] },
      { ...stats, tests: [{ ...test, avg_correct: undefined }] },
      { ...stats, tests: [{ ...test, avg_incorrect: -1 }] },
      {
        ...stats,
        tests: [{ ...test, avg_score_percent: 66.7, avg_questions: undefined }],
      },
      { ...stats, paid_students: undefined },
    ]) {
      expect(adminDashboardSchema.safeParse(bad).success).toBe(false);
    }
  });
});

describe("attemptsText", () => {
  it("counts the finished attempts and says how many timed out", () => {
    expect(attemptsText(3, 1)).toBe("3 attempts (1 timed out)");
    expect(attemptsText(12, 0)).toBe("12 attempts");
    expect(attemptsText(1, 0)).toBe("1 attempt");
    expect(attemptsText(1, 1)).toBe("1 attempt (1 timed out)");
  });

  it("says so plainly when nobody has taken the test", () => {
    expect(attemptsText(0, 0)).toBe("No attempts yet");
  });

  it("groups thousands the Indian way", () => {
    expect(attemptsText(12345, 100)).toBe("12,345 attempts (100 timed out)");
    expect(attemptsText(123456, 0)).toBe("1,23,456 attempts");
  });
});

describe("testsCapNote", () => {
  it("says nothing while every test is listed", () => {
    expect(testsCapNote(0)).toBeNull();
    expect(testsCapNote(TEST_LIMIT - 1)).toBeNull();
  });

  it("says that the list is cut once it reaches the limit", () => {
    expect(TEST_LIMIT).toBe(200);
    expect(testsCapNote(TEST_LIMIT)).toBe(
      "Showing the 200 tests with the most attempts.",
    );
  });
});
