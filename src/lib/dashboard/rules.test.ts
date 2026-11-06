import { describe, expect, it } from "vitest";
import { dashboardStatsSchema } from "@/lib/dashboard/stats";
import {
  historyEntries,
  progressPercent,
  subscriptionLine,
} from "@/lib/dashboard/rules";

describe("progressPercent", () => {
  it("is answered over total, one decimal", () => {
    expect(progressPercent(1, 3)).toBe(33.3);
    expect(progressPercent(2, 3)).toBe(66.7);
    expect(progressPercent(5, 20)).toBe(25);
  });

  it("is 0 when there are no published questions, not NaN", () => {
    expect(progressPercent(0, 0)).toBe(0);
    expect(progressPercent(3, 0)).toBe(0);
  });

  it("never shows 100 until every question is answered", () => {
    expect(progressPercent(2999, 3000)).toBe(99.9);
    expect(progressPercent(199, 200)).toBe(99.5);
    expect(progressPercent(3000, 3000)).toBe(100);
  });

  it("is 100 when everything is answered and never more", () => {
    expect(progressPercent(18, 18)).toBe(100);
    expect(progressPercent(19, 18)).toBe(100);
  });
});

describe("subscriptionLine", () => {
  it("says active until a date, in IST", () => {
    expect(
      subscriptionLine({ state: "active", ends_at: "2026-12-05T20:00:00Z" }),
    ).toEqual({ tone: "active", text: "Active until 6 Dec 2026" });
  });

  it("says when an ended plan ended", () => {
    expect(
      subscriptionLine({ state: "expired", ends_at: "2026-11-01T10:00:00Z" }),
    ).toEqual({ tone: "ended", text: "Your plan ended on 1 Nov 2026" });
  });

  it("does not claim a plan ended when it was cancelled or has not started and its date is ahead", () => {
    const now = new Date("2026-11-06T10:00:00Z");
    expect(
      subscriptionLine(
        { state: "expired", ends_at: "2026-11-26T10:00:00Z" },
        now,
      ),
    ).toEqual({ tone: "ended", text: "Your plan is not active" });
    // The day it ends it is over.
    expect(
      subscriptionLine(
        { state: "expired", ends_at: "2026-11-06T10:00:00Z" },
        now,
      ).text,
    ).toBe("Your plan ended on 6 Nov 2026");
  });

  it("says there is no plan for a student who never had one", () => {
    expect(subscriptionLine({ state: "none", ends_at: null })).toEqual({
      tone: "ended",
      text: "You do not have a plan yet",
    });
  });
});

describe("historyEntries", () => {
  const base = {
    startedAt: "2026-11-03T09:00:00Z",
    correct: 3,
    incorrect: 1,
    total: 6,
  };

  it("links a test to its result and a practice session to its summary", () => {
    const [test, practice] = historyEntries([
      { ...base, id: "t1", mode: "test", testTitle: "Maths 5q" },
      { ...base, id: "p1", mode: "practice", testTitle: null },
    ]);
    expect(test).toMatchObject({
      label: "Maths 5q",
      href: "/results/t1",
      answered: 4,
      accuracy: 75,
    });
    expect(practice).toMatchObject({
      label: "Practice session",
      href: "/practice/p1",
    });
  });

  it("names a test whose title is no longer readable", () => {
    expect(
      historyEntries([{ ...base, id: "t2", mode: "test", testTitle: null }])[0]
        .label,
    ).toBe("A test");
  });

  it("shows 0% accuracy for an attempt with nothing answered", () => {
    expect(
      historyEntries([
        {
          ...base,
          id: "p2",
          mode: "practice",
          testTitle: null,
          correct: 0,
          incorrect: 0,
        },
      ])[0],
    ).toMatchObject({ answered: 0, accuracy: 0 });
  });

  it("keeps the order it was given", () => {
    expect(
      historyEntries([
        { ...base, id: "a", mode: "practice", testTitle: null },
        { ...base, id: "b", mode: "practice", testTitle: null },
      ]).map((e) => e.id),
    ).toEqual(["a", "b"]);
  });
});

describe("dashboardStatsSchema", () => {
  const valid = {
    attempted: 6,
    correct: 5,
    incorrect: 1,
    answered_questions: 3,
    published_questions: 18,
    subjects: [
      {
        id: "0fdce553-9add-4088-8a7a-68634290acff",
        name: "Mathematics",
        answered: 3,
        total: 6,
      },
    ],
    subscription: { state: "active", ends_at: "2026-12-05T20:00:00+00:00" },
  };

  it("accepts what the database function returns", () => {
    expect(dashboardStatsSchema.safeParse(valid).success).toBe(true);
    expect(
      dashboardStatsSchema.safeParse({
        ...valid,
        subjects: [],
        subscription: { state: "none", ends_at: null },
      }).success,
    ).toBe(true);
  });

  it("rejects a result that is missing a figure or has an unknown plan state", () => {
    const { attempted: _omitted, ...missing } = valid;
    void _omitted;
    expect(dashboardStatsSchema.safeParse(missing).success).toBe(false);
    expect(
      dashboardStatsSchema.safeParse({
        ...valid,
        subscription: { state: "cancelled", ends_at: null },
      }).success,
    ).toBe(false);
    expect(
      dashboardStatsSchema.safeParse({ ...valid, correct: -1 }).success,
    ).toBe(false);
  });
});
