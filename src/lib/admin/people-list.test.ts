import { describe, expect, it } from "vitest";
import {
  mobileChange,
  parseStudentParams,
  parseSubscriptionParams,
  studentPageSchema,
  studentsHref,
  subscriptionPageSchema,
  subscriptionReason,
  subscriptionStateText,
  subscriptionsHref,
} from "@/lib/admin/people-list";

describe("parseStudentParams", () => {
  it("defaults to page 1 and no search", () => {
    expect(parseStudentParams({})).toEqual({ q: undefined, page: 1 });
  });

  it("trims the search, drops an empty one and cuts a long one", () => {
    expect(parseStudentParams({ q: "  asha  " }).q).toBe("asha");
    expect(parseStudentParams({ q: "   " }).q).toBeUndefined();
    expect(parseStudentParams({ q: "x".repeat(300) }).q).toHaveLength(100);
  });

  it("takes the first of repeated parameters", () => {
    expect(parseStudentParams({ q: ["a", "b"], page: ["3", "4"] })).toEqual({
      q: "a",
      page: 3,
    });
  });

  it("falls back to page 1 for anything that is not a whole page number", () => {
    for (const page of [
      "0",
      "-2",
      "1.5",
      "abc",
      "",
      "1e3",
      "NaN",
      "9".repeat(20),
    ]) {
      expect(parseStudentParams({ page }).page, page).toBe(1);
    }
    expect(parseStudentParams({ page: "7" }).page).toBe(7);
  });

  // The page number becomes a database offset ((page - 1) * 25, an integer column): a page
  // that cannot fit would make the list throw instead of showing an empty page.
  it("accepts pages up to 99999 and treats a bigger number as page 1", () => {
    expect(parseStudentParams({ page: "99999" }).page).toBe(99999);
    expect(parseStudentParams({ page: "100000" }).page).toBe(1);
    expect(parseStudentParams({ page: "900000000" }).page).toBe(1);
    expect((99999 - 1) * 25).toBeLessThan(2_147_483_647);
  });
});

describe("parseSubscriptionParams", () => {
  it("accepts the three filters and defaults to all", () => {
    expect(parseSubscriptionParams({}).filter).toBe("all");
    expect(parseSubscriptionParams({ filter: "active" }).filter).toBe("active");
    expect(parseSubscriptionParams({ filter: "ended" }).filter).toBe("ended");
    expect(parseSubscriptionParams({ filter: "all" }).filter).toBe("all");
  });

  it("ignores a filter it does not know instead of failing", () => {
    for (const filter of ["expired", "ACTIVE", "", "active; drop table", "1"]) {
      expect(parseSubscriptionParams({ filter }).filter, filter).toBe("all");
    }
  });

  it("parses the page like the students list", () => {
    expect(parseSubscriptionParams({ page: "2" }).page).toBe(2);
    expect(parseSubscriptionParams({ page: "x" }).page).toBe(1);
  });
});

describe("hrefs", () => {
  it("leave out defaults", () => {
    expect(studentsHref({})).toBe("/admin/students");
    expect(studentsHref({ page: 1 })).toBe("/admin/students");
    expect(subscriptionsHref({ filter: "all", page: 1 })).toBe(
      "/admin/subscriptions",
    );
  });

  it("carry the search and the page, encoded", () => {
    expect(studentsHref({ q: "a&b c", page: 3 })).toBe(
      "/admin/students?q=a%26b+c&page=3",
    );
    expect(subscriptionsHref({ filter: "active", page: 2 })).toBe(
      "/admin/subscriptions?filter=active&page=2",
    );
  });
});

describe("subscriptionStateText", () => {
  const NOW = new Date("2026-11-20T10:00:00Z");

  it("says what an admin needs: active until, ended on, or no plan", () => {
    expect(subscriptionStateText("active", "2027-01-10T10:00:00Z", NOW)).toBe(
      "Active until 10 Jan 2027",
    );
    expect(subscriptionStateText("ended", "2026-11-01T10:00:00Z", NOW)).toBe(
      "Not active (last ended 1 Nov 2026)",
    );
    expect(subscriptionStateText("none", null, NOW)).toBe("No plan");
  });

  // A cancelled plan still in date and one that has not started have an end date ahead of
  // us: nothing has ended, and the text must not say it has.
  it("calls a date in the future an end date, not a last end", () => {
    expect(subscriptionStateText("ended", "2026-12-14T10:00:00Z", NOW)).toBe(
      "Not active (end date 14 Dec 2026)",
    );
  });

  it("does not invent a date it was not given", () => {
    expect(subscriptionStateText("active", null, NOW)).toBe("Active");
    expect(subscriptionStateText("ended", null, NOW)).toBe("Not active");
  });
});

describe("subscriptionReason", () => {
  const NOW = new Date("2026-11-20T10:00:00Z");
  const row = (o: Partial<Parameters<typeof subscriptionReason>[0]> = {}) => ({
    status: "active" as const,
    starts_at: "2026-11-01T00:00:00Z",
    ends_at: "2026-12-01T00:00:00Z",
    is_active: true,
    ...o,
  });

  it("is empty for an active plan", () => {
    expect(subscriptionReason(row(), NOW)).toBe("");
  });

  it("names why a plan is not active, so the list tells the cases apart", () => {
    expect(
      subscriptionReason(row({ is_active: false, status: "cancelled" }), NOW),
    ).toBe("cancelled");
    expect(
      subscriptionReason(row({ is_active: false, status: "expired" }), NOW),
    ).toBe("marked expired");
    expect(
      subscriptionReason(
        row({ is_active: false, starts_at: "2026-11-25T00:00:00Z" }),
        NOW,
      ),
    ).toBe("not started yet");
    expect(
      subscriptionReason(
        row({ is_active: false, ends_at: "2026-11-10T00:00:00Z" }),
        NOW,
      ),
    ).toBe("ended");
  });

  it("puts a cancelled status first, even for a plan that also ended", () => {
    expect(
      subscriptionReason(
        row({
          is_active: false,
          status: "cancelled",
          ends_at: "2026-11-10T00:00:00Z",
        }),
        NOW,
      ),
    ).toBe("cancelled");
  });
});

describe("mobileChange", () => {
  it("an empty entry releases the number", () => {
    expect(mobileChange("")).toEqual({ kind: "release" });
    expect(mobileChange("   ")).toEqual({ kind: "release" });
  });

  // Releasing frees a number for anyone: it needs the field to be there and empty, not
  // merely missing (a request without the field is not an instruction to release).
  it("a field that is missing is refused, not read as a release", () => {
    expect(mobileChange(undefined)).toEqual({ kind: "invalid" });
  });

  it("a valid entry is stored as +91 and ten digits, however it was typed", () => {
    for (const typed of [
      "9876543210",
      "98765 43210",
      "98765-43210",
      "+91 98765 43210",
      "919876543210",
      " +919876543210 ",
    ]) {
      expect(mobileChange(typed), typed).toEqual({
        kind: "set",
        mobile: "+919876543210",
      });
    }
  });

  it("refuses what is not an Indian mobile number", () => {
    for (const typed of [
      "12345",
      "5987654321",
      "98765432101",
      "98765 4321",
      "abcdefghij",
      "+1 9876543210",
      "9876543210; drop table",
      "९८७६५४३२१०",
    ]) {
      expect(mobileChange(typed).kind, typed).toBe("invalid");
    }
  });
});

const ID = "3f2b8c1e-5d4a-4c7b-9e1f-0a1b2c3d4e5f";

describe("studentPageSchema", () => {
  const row = {
    id: ID,
    full_name: "Asha Rao",
    email: "asha@example.test",
    mobile: "+919876543210",
    joined: "2026-11-01T10:00:00+00:00",
    state: "active",
    ends_at: "2027-01-10T10:00:00+00:00",
  };

  it("accepts what the database returns, with and without a mobile or an end date", () => {
    expect(
      studentPageSchema.parse({ total: 1, rows: [row] }).rows[0].email,
    ).toBe("asha@example.test");
    expect(
      studentPageSchema.safeParse({
        total: 1,
        rows: [{ ...row, mobile: null, ends_at: null, state: "none" }],
      }).success,
    ).toBe(true);
    expect(studentPageSchema.safeParse({ total: 0, rows: [] }).success).toBe(
      true,
    );
    // An account without an email (another way of signing in) must not break the page.
    expect(
      studentPageSchema.safeParse({ total: 1, rows: [{ ...row, email: null }] })
        .success,
    ).toBe(true);
  });

  it("refuses a shape it does not know, so a changed function is an error, not a blank page", () => {
    for (const bad of [
      null,
      {},
      { total: "1", rows: [] },
      { total: 1, rows: [{ ...row, state: "expired" }] },
      { total: 1, rows: [{ ...row, id: "not-a-uuid" }] },
      { total: 1, rows: [{ ...row, email: undefined }] },
      { total: 1, rows: [{ ...row, email: 5 }] },
      { total: -1, rows: [] },
    ]) {
      expect(studentPageSchema.safeParse(bad).success).toBe(false);
    }
  });
});

describe("subscriptionPageSchema", () => {
  const row = {
    id: ID,
    student_id: ID,
    full_name: "Asha Rao",
    email: "asha@example.test",
    plan_name: "1 Month",
    status: "active",
    starts_at: "2026-11-01T10:00:00+00:00",
    ends_at: "2026-12-01T10:00:00+00:00",
    is_active: true,
    order_id: "order_abc",
    payment_id: "pay_abc",
  };

  it("accepts a row, with or without a payment id", () => {
    expect(
      subscriptionPageSchema.safeParse({ total: 1, rows: [row] }).success,
    ).toBe(true);
    expect(
      subscriptionPageSchema.safeParse({
        total: 1,
        rows: [{ ...row, payment_id: null }],
      }).success,
    ).toBe(true);
  });

  it("refuses an unknown status and a missing flag", () => {
    expect(
      subscriptionPageSchema.safeParse({
        total: 1,
        rows: [{ ...row, status: "paused" }],
      }).success,
    ).toBe(false);
    expect(
      subscriptionPageSchema.safeParse({
        total: 1,
        rows: [{ ...row, is_active: undefined }],
      }).success,
    ).toBe(false);
  });
});
