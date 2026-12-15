import { formatDuration, formatRupees } from "@/lib/format";

// Pure rules for the plans page (section 12, W4-01).

export type SubscriptionRow = {
  status: "active" | "expired" | "cancelled";
  starts_at: string;
  ends_at: string;
};

// The same date rule as has_active_subscription and student_dashboard_stats (DEC-11):
// a plan is active only when its status is 'active' and starts_at <= now < ends_at.
// The result has the shape subscriptionLine() takes, so the dashboard and this page
// say the same thing about the same student. A renewal starts while the old plan is
// still running, so the active end date is the latest of the active rows.
export function summariseSubscription(
  rows: readonly SubscriptionRow[],
  now: Date = new Date(),
): { state: "active" | "expired" | "none"; ends_at: string | null } {
  const latest = (list: readonly SubscriptionRow[]) =>
    list.reduce<SubscriptionRow | null>(
      (best, r) =>
        best === null || Date.parse(r.ends_at) > Date.parse(best.ends_at)
          ? r
          : best,
      null,
    );

  const active = rows.filter(
    (r) =>
      r.status === "active" &&
      Date.parse(r.starts_at) <= now.getTime() &&
      Date.parse(r.ends_at) > now.getTime(),
  );
  if (active.length > 0) {
    return { state: "active", ends_at: latest(active)?.ends_at ?? null };
  }
  if (rows.length > 0) {
    return { state: "expired", ends_at: latest(rows)?.ends_at ?? null };
  }
  return { state: "none", ends_at: null };
}

// The plan that costs least for each day it runs, which the pages show in the brand's
// amber as "Best value" (DEC-85, as on the client's brochure). Null with fewer than two
// plans, or when the cheapest day is shared: nothing is the best then.
export function bestValuePlanId(
  plans: readonly { id: string; price_paise: number; duration_days: number }[],
): string | null {
  const rated = plans
    .filter((plan) => plan.duration_days > 0 && plan.price_paise > 0)
    .map((plan) => ({
      id: plan.id,
      perDay: plan.price_paise / plan.duration_days,
    }))
    .sort((a, b) => a.perDay - b.perDay);
  if (rated.length < 2 || rated[0].perDay === rated[1].perDay) return null;
  return rated[0].id;
}

// What the best value plan's card looks like, on the homepage and the pricing page.
export const BEST_VALUE_CARD =
  "border-brand-amber bg-brand-amber text-foreground [&_[data-slot=card-description]]:text-foreground";
export const BEST_VALUE_LABEL = "Best value";

export function planPriceText(plan: {
  price_paise: number;
  duration_days: number;
}): string {
  return `${formatRupees(plan.price_paise)} for ${formatDuration(plan.duration_days)}`;
}
