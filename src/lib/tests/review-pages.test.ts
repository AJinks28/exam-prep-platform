import { describe, expect, it } from "vitest";
import {
  clampReviewPage,
  reviewPageCount,
  reviewPageItems,
  reviewPageRange,
} from "./review-pages";

const list = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

describe("review pages", () => {
  it("counts pages of ten, with at least one", () => {
    expect(reviewPageCount(0)).toBe(1);
    expect(reviewPageCount(6)).toBe(1);
    expect(reviewPageCount(10)).toBe(1);
    expect(reviewPageCount(11)).toBe(2);
    expect(reviewPageCount(125)).toBe(13);
  });

  it("keeps a page within the pages there are", () => {
    expect(clampReviewPage(-1, 25)).toBe(0);
    expect(clampReviewPage(2, 25)).toBe(2);
    expect(clampReviewPage(3, 25)).toBe(2);
    expect(clampReviewPage(Number.NaN, 25)).toBe(0);
    expect(clampReviewPage(1.7, 25)).toBe(1);
  });

  it("gives each page its ten items, and the last page the rest", () => {
    expect(reviewPageItems(list(25), 0)).toEqual(list(10));
    expect(reviewPageItems(list(25), 2)).toEqual([21, 22, 23, 24, 25]);
    expect(reviewPageItems(list(6), 0)).toEqual(list(6));
    expect(reviewPageItems([], 0)).toEqual([]);
  });

  it("labels a page by its first and last question", () => {
    expect(reviewPageRange(0, 125)).toEqual({ from: 1, to: 10 });
    expect(reviewPageRange(12, 125)).toEqual({ from: 121, to: 125 });
    expect(reviewPageRange(0, 0)).toEqual({ from: 0, to: 0 });
  });
});
