import { z } from "zod";

// Referrals (item 8 of the client's revision list, DEC-83). The client pays a cashback
// by hand, so the platform only records who joined with whose code and shows the admin
// which referrals count. Pure, so the rules are tested; the database functions are given
// the cap.

// How many referrals count for one student: the first ten of their friends to buy a plan.
export const REFERRAL_CAP = 10;

// The most rows the admin's page asks for.
export const REFERRAL_LIST_LIMIT = 1000;

// A code is compared in capitals: "ab12cd34 " typed by a friend is AB12CD34.
export function normalizeReferralCode(typed: string): string {
  return typed.trim().toUpperCase();
}

// One referred student, as admin_referrals returns it.
export const referralRowSchema = z.object({
  referrer_id: z.guid(),
  referrer_name: z.string(),
  referrer_email: z.string().nullable(),
  referrer_mobile: z.string().nullable(),
  referrer_code: z.string(),
  student_id: z.guid(),
  student_name: z.string(),
  student_email: z.string().nullable(),
  joined_at: z.string(),
  first_paid_at: z.string().nullable(),
  paid_rank: z.number().int().min(1).nullable(),
  cashback_paid_at: z.string().nullable(),
});
export type ReferralRow = z.infer<typeof referralRowSchema>;

// pending: joined, has not bought a plan. counts: among the referrer's first
// REFERRAL_CAP to pay. over: paid, but after the cap was reached.
export type ReferralState = "pending" | "counts" | "over";

export function referralState(row: {
  first_paid_at: string | null;
  paid_rank: number | null;
}): ReferralState {
  if (row.first_paid_at === null || row.paid_rank === null) return "pending";
  return row.paid_rank <= REFERRAL_CAP ? "counts" : "over";
}

export function referralStateText(row: {
  first_paid_at: string | null;
  paid_rank: number | null;
}): string {
  const state = referralState(row);
  if (state === "pending") return "Has not bought a plan yet";
  if (state === "counts") return `Counts (${row.paid_rank} of ${REFERRAL_CAP})`;
  return `Past the limit of ${REFERRAL_CAP}`;
}

export type ReferrerGroup = {
  referrer: {
    id: string;
    name: string;
    email: string | null;
    mobile: string | null;
    code: string;
  };
  students: ReferralRow[];
  // Referred students who count, and how many of those cashbacks are marked paid.
  counted: number;
  settled: number;
};

// The rows grouped by referrer, in the order they arrive (referrers by name, their
// students by the day they joined).
export function groupByReferrer(rows: readonly ReferralRow[]): ReferrerGroup[] {
  const groups = new Map<string, ReferrerGroup>();
  for (const row of rows) {
    let group = groups.get(row.referrer_id);
    if (!group) {
      group = {
        referrer: {
          id: row.referrer_id,
          name: row.referrer_name,
          email: row.referrer_email,
          mobile: row.referrer_mobile,
          code: row.referrer_code,
        },
        students: [],
        counted: 0,
        settled: 0,
      };
      groups.set(row.referrer_id, group);
    }
    group.students.push(row);
    if (referralState(row) === "counts") {
      group.counted += 1;
      if (row.cashback_paid_at !== null) group.settled += 1;
    }
  }
  return [...groups.values()];
}

// "3 joined, 2 count, 1 cashback paid, 1 to pay", for a referrer's heading.
export function referrerSummary(group: ReferrerGroup): string {
  const joined = group.students.length;
  const owed = group.counted - group.settled;
  const parts = [
    `${joined} joined`,
    `${group.counted} count${group.counted === 1 ? "s" : ""}`,
    `${group.settled} cashback${group.settled === 1 ? "" : "s"} paid`,
  ];
  if (owed > 0) parts.push(`${owed} to pay`);
  return parts.join(", ");
}

// What the student's dashboard shows: referral_summary's answer.
export const referralSummarySchema = z.object({
  code: z.string(),
  joined: z.number().int().min(0),
  paid: z.number().int().min(0),
});

export function referralSummaryText(joined: number, paid: number): string {
  if (joined === 0) return "Nobody has joined with your code yet.";
  const friends = `${joined} friend${joined === 1 ? " has" : "s have"} joined with your code`;
  return `${friends}, and ${paid} of them ${paid === 1 ? "has" : "have"} bought a plan.`;
}
