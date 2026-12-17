// The review of a finished test is shown a page at a time (R2-07, D5): ten questions a
// page, so a long paper is not one endless list.
export const REVIEW_PAGE_SIZE = 10;

export function reviewPageCount(
  total: number,
  size = REVIEW_PAGE_SIZE,
): number {
  return Math.max(1, Math.ceil(total / size));
}

// The page asked for, kept within the pages there are.
export function clampReviewPage(
  page: number,
  total: number,
  size = REVIEW_PAGE_SIZE,
): number {
  const last = reviewPageCount(total, size) - 1;
  if (!Number.isFinite(page)) return 0;
  return Math.min(Math.max(0, Math.trunc(page)), last);
}

// The first and last position (counted from 1) a page shows, for its label.
export function reviewPageRange(
  page: number,
  total: number,
  size = REVIEW_PAGE_SIZE,
): { from: number; to: number } {
  if (total === 0) return { from: 0, to: 0 };
  const current = clampReviewPage(page, total, size);
  return {
    from: current * size + 1,
    to: Math.min(total, (current + 1) * size),
  };
}

export function reviewPageItems<T>(
  items: readonly T[],
  page: number,
  size = REVIEW_PAGE_SIZE,
): T[] {
  const current = clampReviewPage(page, items.length, size);
  return items.slice(current * size, (current + 1) * size);
}
