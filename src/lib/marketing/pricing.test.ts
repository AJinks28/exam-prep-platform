import { describe, expect, it } from "vitest";
import {
  lowestPricePaise,
  monthlyRupees,
  planMonths,
  savingAgainstShortest,
  timesWord,
} from "@/lib/marketing/pricing";

const three = { id: "3", price_paise: 34900, duration_days: 90 };
const six = { id: "6", price_paise: 54900, duration_days: 180 };
const twelve = { id: "12", price_paise: 74900, duration_days: 365 };
const plans = [three, six, twelve];

describe("planMonths", () => {
  it("reads the client's plan lengths as 3, 6 and 12 months", () => {
    expect(planMonths(90)).toBe(3);
    expect(planMonths(180)).toBe(6);
    expect(planMonths(365)).toBe(12);
    expect(planMonths(30)).toBe(1);
  });

  it("gives nothing for a length that is not about a whole number of months", () => {
    expect(planMonths(45)).toBeNull();
    expect(planMonths(10)).toBeNull();
    expect(planMonths(0)).toBeNull();
    expect(planMonths(-30)).toBeNull();
  });
});

describe("monthlyRupees", () => {
  it("gives the client's figures: about ₹116, ₹92 and ₹62 a month", () => {
    expect(monthlyRupees(three)).toBe(116);
    expect(monthlyRupees(six)).toBe(92);
    expect(monthlyRupees(twelve)).toBe(62);
  });

  it("gives nothing for an odd length or a price of zero", () => {
    expect(
      monthlyRupees({ id: "x", price_paise: 10000, duration_days: 45 }),
    ).toBeNull();
    expect(
      monthlyRupees({ id: "x", price_paise: 0, duration_days: 90 }),
    ).toBeNull();
  });
});

describe("savingAgainstShortest", () => {
  it("says the 12-month plan is 46% less than four 3-month plans", () => {
    expect(savingAgainstShortest(twelve, plans)).toEqual({
      percent: 46,
      times: 4,
      shortestMonths: 3,
    });
  });

  it("works out the 6-month plan against two 3-month plans", () => {
    // 2 x 349 = 698; 549 is 21.3% less.
    expect(savingAgainstShortest(six, plans)?.percent).toBe(21);
  });

  it("says nothing for the shortest plan, a plan that is not cheaper, or lengths that do not divide", () => {
    expect(savingAgainstShortest(three, plans)).toBeNull();
    const dear = { id: "d", price_paise: 200000, duration_days: 365 };
    expect(savingAgainstShortest(dear, [three, dear])).toBeNull();
    const four = { id: "4", price_paise: 40000, duration_days: 120 };
    expect(savingAgainstShortest(four, [three, four])).toBeNull();
  });
});

describe("lowestPricePaise and timesWord", () => {
  it("finds the cheapest plan for 'Plans from'", () => {
    expect(lowestPricePaise(plans)).toBe(34900);
    expect(lowestPricePaise([])).toBeNull();
  });

  it("spells small counts as words", () => {
    expect(timesWord(4)).toBe("four");
    expect(timesWord(2)).toBe("two");
    expect(timesWord(12)).toBe("12");
  });
});
