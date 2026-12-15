import { describe, expect, it } from "vitest";
import {
  bestValuePlanId,
  planPriceText,
  summariseSubscription,
  type SubscriptionRow,
} from "@/lib/subscribe/rules";

const NOW = new Date("2026-11-20T10:00:00Z");

function row(overrides: Partial<SubscriptionRow> = {}): SubscriptionRow {
  return {
    status: "active",
    starts_at: "2026-11-01T00:00:00Z",
    ends_at: "2026-12-01T00:00:00Z",
    ...overrides,
  };
}

describe("summariseSubscription", () => {
  it("is none when the student never had a plan", () => {
    expect(summariseSubscription([], NOW)).toEqual({
      state: "none",
      ends_at: null,
    });
  });

  it("is active, with its end date, inside the dates", () => {
    expect(summariseSubscription([row()], NOW)).toEqual({
      state: "active",
      ends_at: "2026-12-01T00:00:00Z",
    });
  });

  it("is expired once the end date has passed, and shows when it ended", () => {
    const ended = row({ ends_at: "2026-11-10T00:00:00Z" });
    expect(summariseSubscription([ended], NOW)).toEqual({
      state: "expired",
      ends_at: "2026-11-10T00:00:00Z",
    });
  });

  it("treats the end instant itself as ended (ends_at > now, as in SQL)", () => {
    const edge = row({ ends_at: NOW.toISOString() });
    expect(summariseSubscription([edge], NOW).state).toBe("expired");
  });

  it("treats the start instant itself as started (starts_at <= now)", () => {
    const edge = row({ starts_at: NOW.toISOString() });
    expect(summariseSubscription([edge], NOW).state).toBe("active");
  });

  it("is not active before it starts", () => {
    const later = row({ starts_at: "2026-11-25T00:00:00Z" });
    expect(summariseSubscription([later], NOW).state).toBe("expired");
  });

  it("is not active when cancelled, even inside the dates", () => {
    const cancelled = row({ status: "cancelled" });
    expect(summariseSubscription([cancelled], NOW).state).toBe("expired");
  });

  it("is not active when marked expired, even inside the dates", () => {
    const marked = row({ status: "expired" });
    expect(summariseSubscription([marked], NOW).state).toBe("expired");
  });

  it("takes the latest end among the active rows (a renewal extends)", () => {
    const first = row({ ends_at: "2026-12-01T00:00:00Z" });
    const renewal = row({
      starts_at: "2026-11-15T00:00:00Z",
      ends_at: "2027-01-01T00:00:00Z",
    });
    expect(summariseSubscription([renewal, first], NOW)).toEqual({
      state: "active",
      ends_at: "2027-01-01T00:00:00Z",
    });
  });

  it("ignores a later end that is not active when an active row exists", () => {
    const active = row();
    const cancelledLater = row({
      status: "cancelled",
      ends_at: "2027-06-01T00:00:00Z",
    });
    expect(summariseSubscription([cancelledLater, active], NOW)).toEqual({
      state: "active",
      ends_at: "2026-12-01T00:00:00Z",
    });
  });

  it("shows the latest end among the rows when none is active", () => {
    const old = row({ ends_at: "2026-09-01T00:00:00Z" });
    const newer = row({ ends_at: "2026-11-10T00:00:00Z" });
    expect(summariseSubscription([old, newer], NOW)).toEqual({
      state: "expired",
      ends_at: "2026-11-10T00:00:00Z",
    });
  });

  it("compares instants, not strings (offsets differ)", () => {
    // 2026-11-20T15:00+05:30 is 09:30Z: before NOW (10:00Z), so already ended.
    const offset = row({ ends_at: "2026-11-20T15:00:00+05:30" });
    expect(summariseSubscription([offset], NOW).state).toBe("expired");
  });
});

describe("planPriceText", () => {
  it("shows rupees and the length", () => {
    expect(planPriceText({ price_paise: 29900, duration_days: 30 })).toBe(
      "₹299 for 1 month",
    );
    expect(planPriceText({ price_paise: 249900, duration_days: 365 })).toBe(
      "₹2,499 for 1 year",
    );
  });

  it("shows paise when the price is not whole rupees", () => {
    expect(planPriceText({ price_paise: 29950, duration_days: 90 })).toBe(
      "₹299.50 for 3 months",
    );
  });
});

describe("bestValuePlanId (DEC-85)", () => {
  const plan = (id: string, price_paise: number, duration_days: number) => ({
    id,
    price_paise,
    duration_days,
  });

  it("is the plan that costs least for a day: the brochure's twelve months", () => {
    expect(
      bestValuePlanId([
        plan("three", 34_900, 90),
        plan("six", 54_900, 180),
        plan("twelve", 74_900, 365),
      ]),
    ).toBe("twelve");
    // Not simply the longest or the cheapest: a dear long plan is not the best value.
    expect(
      bestValuePlanId([plan("short", 10_000, 30), plan("long", 200_000, 365)]),
    ).toBe("short");
  });

  it("is nobody with one plan, no plan, or two that cost the same for a day", () => {
    expect(bestValuePlanId([])).toBeNull();
    expect(bestValuePlanId([plan("only", 34_900, 90)])).toBeNull();
    expect(
      bestValuePlanId([plan("a", 10_000, 30), plan("b", 20_000, 60)]),
    ).toBeNull();
  });

  it("leaves out a plan with no length or no price", () => {
    expect(
      bestValuePlanId([
        plan("broken", 0, 30),
        plan("endless", 10_000, 0),
        plan("a", 10_000, 30),
        plan("b", 15_000, 60),
      ]),
    ).toBe("b");
  });
});
