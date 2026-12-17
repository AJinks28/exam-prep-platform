// Pure rules for the homepage's pricing cards (docs/RELEASE_2_PLAN.md R2-04): every
// figure on a card is computed from the plans in the database, never typed, so a price
// change in the admin's data cannot leave a wrong "about ₹X a month" behind.

export type PricedPlan = {
  id: string;
  price_paise: number;
  duration_days: number;
};

// A plan's length in whole months: 90 days is 3, 180 is 6, 365 is 12. Null when the
// length is not close to a whole number of months (a 45-day plan), so nothing is shown
// rather than a misleading figure.
export function planMonths(durationDays: number): number | null {
  if (durationDays <= 0) return null;
  const months = Math.round(durationDays / 30.4);
  if (months < 1) return null;
  return Math.abs(durationDays - months * 30.4) <= 6 ? months : null;
}

// "About ₹116 a month": the price over the months, rounded to whole rupees.
export function monthlyRupees(plan: PricedPlan): number | null {
  const months = planMonths(plan.duration_days);
  if (months === null || plan.price_paise <= 0) return null;
  return Math.round(plan.price_paise / 100 / months);
}

// "46% less than four 3-month plans": how much cheaper a plan is than buying the
// shortest plan enough times to cover the same length. Null when the lengths do not
// divide evenly, when it is not cheaper, or for the shortest plan itself.
export function savingAgainstShortest(
  plan: PricedPlan,
  plans: readonly PricedPlan[],
): { percent: number; times: number; shortestMonths: number } | null {
  const months = planMonths(plan.duration_days);
  const withMonths = plans
    .map((p) => ({ plan: p, months: planMonths(p.duration_days) }))
    .filter((p): p is { plan: PricedPlan; months: number } => p.months !== null)
    .sort((a, b) => a.months - b.months);
  const shortest = withMonths[0];
  if (months === null || !shortest || shortest.plan.id === plan.id) return null;
  if (months % shortest.months !== 0) return null;
  const times = months / shortest.months;
  const repeated = shortest.plan.price_paise * times;
  const percent = Math.floor(((repeated - plan.price_paise) / repeated) * 100);
  return percent > 0
    ? { percent, times, shortestMonths: shortest.months }
    : null;
}

// The cheapest active plan's price, for "Plans from ₹349". Null with no plans.
export function lowestPricePaise(plans: readonly PricedPlan[]): number | null {
  const prices = plans.map((p) => p.price_paise).filter((p) => p > 0);
  return prices.length > 0 ? Math.min(...prices) : null;
}

// The words for a number of plans, as the design writes them: "four 3-month plans".
const COUNT_WORDS = ["", "one", "two", "three", "four", "five", "six"];
export function timesWord(times: number): string {
  return COUNT_WORDS[times] ?? String(times);
}
