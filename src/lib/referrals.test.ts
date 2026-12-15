import { describe, expect, it } from "vitest";
import {
  groupByReferrer,
  normalizeReferralCode,
  REFERRAL_NO_CAP,
  REFERRAL_CASHBACK,
  referralRowSchema,
  referralState,
  referralStateText,
  referralSummaryText,
  referrerSummary,
  type ReferralRow,
} from "@/lib/referrals";

const A = "3f2b8c1e-5d4a-4c7b-9e1f-0a1b2c3d4e5f";
const B = "4f2b8c1e-5d4a-4c7b-9e1f-0a1b2c3d4e5f";
let next = 0;
const row = (over: Partial<ReferralRow> = {}): ReferralRow => ({
  referrer_id: A,
  referrer_name: "Asha",
  referrer_email: "asha@example.test",
  referrer_mobile: "+919000000001",
  referrer_code: "AB12CD34",
  student_id: `5f2b8c1e-5d4a-4c7b-9e1f-0a1b2c3d${String(1000 + next++)}`,
  student_name: "Friend",
  student_email: "friend@example.test",
  joined_at: "2026-12-01T10:00:00Z",
  first_paid_at: null,
  paid_rank: null,
  cashback_paid_at: null,
  ...over,
});
const paid = (rank: number, settled = false) =>
  row({
    first_paid_at: "2026-12-02T10:00:00Z",
    paid_rank: rank,
    cashback_paid_at: settled ? "2026-12-03T10:00:00Z" : null,
  });

describe("normalizeReferralCode", () => {
  it("compares a code in capitals, without the spaces around it", () => {
    expect(normalizeReferralCode(" ab12cd34 ")).toBe("AB12CD34");
    expect(normalizeReferralCode("AB12CD34")).toBe("AB12CD34");
  });
});

describe("referralState", () => {
  it("is pending until the friend has paid", () => {
    expect(referralState(row())).toBe("pending");
    expect(referralStateText(row())).toBe("Has not bought a plan yet");
  });

  it("counts every friend who has paid: there is no limit (DEC-86)", () => {
    expect(referralState(paid(1))).toBe("counts");
    expect(referralState(paid(11))).toBe("counts");
    expect(referralState(paid(500))).toBe("counts");
    expect(referralStateText(paid(3))).toBe("Has bought a plan: counts");
    expect(REFERRAL_NO_CAP).toBeGreaterThan(100_000);
  });

  it("does not count a row that has a payment date and no place", () => {
    expect(
      referralState({ first_paid_at: "2026-12-02T10:00:00Z", paid_rank: null }),
    ).toBe("pending");
  });
});

describe("groupByReferrer", () => {
  it("keeps the order, groups by referrer and counts what counts and what is settled", () => {
    const rows = [
      paid(1, true),
      paid(2),
      row(),
      paid(11, true),
      row({ referrer_id: B, referrer_name: "Bela", referrer_code: "ZZ99YY88" }),
    ];
    const groups = groupByReferrer(rows);
    expect(groups.map((g) => g.referrer.name)).toEqual(["Asha", "Bela"]);
    expect(groups[0].students).toHaveLength(4);
    // Every friend who has paid counts, however many there are (DEC-86).
    expect(groups[0].counted).toBe(3);
    expect(groups[0].settled).toBe(2);
    expect(groups[1]).toMatchObject({ counted: 0, settled: 0 });
    expect(groups[1].referrer.code).toBe("ZZ99YY88");
  });

  it("says in words what a referrer is owed", () => {
    const [group] = groupByReferrer([paid(1, true), paid(2), row()]);
    expect(referrerSummary(group)).toBe(
      "3 joined, 2 count, 1 cashback paid, 1 to pay",
    );
    const [settled] = groupByReferrer([paid(1, true)]);
    expect(referrerSummary(settled)).toBe(
      "1 joined, 1 counts, 1 cashback paid",
    );
    const [none] = groupByReferrer([row()]);
    expect(referrerSummary(none)).toBe("1 joined, 0 count, 0 cashbacks paid");
  });
});

describe("referralRowSchema", () => {
  it("accepts what the database returns and refuses another shape", () => {
    expect(referralRowSchema.safeParse(paid(1)).success).toBe(true);
    expect(
      referralRowSchema.safeParse({ ...paid(1), paid_rank: 0 }).success,
    ).toBe(false);
    expect(
      referralRowSchema.safeParse({ ...row(), referrer_code: undefined })
        .success,
    ).toBe(false);
  });
});

describe("REFERRAL_CASHBACK", () => {
  it("is the client's offer: 49 for the six-month plan and 99 for the twelve-month plan", () => {
    expect(REFERRAL_CASHBACK).toEqual({ sixMonths: 49, twelveMonths: 99 });
  });
});

describe("referralSummaryText", () => {
  it("says how many joined and how many of them bought a plan", () => {
    expect(referralSummaryText(0, 0)).toBe(
      "Nobody has joined with your code yet.",
    );
    expect(referralSummaryText(1, 0)).toBe(
      "1 friend has joined with your code, and 0 of them have bought a plan.",
    );
    expect(referralSummaryText(3, 1)).toBe(
      "3 friends have joined with your code, and 1 of them has bought a plan.",
    );
  });
});
