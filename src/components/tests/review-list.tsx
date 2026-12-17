"use client";

import { useRef, useState } from "react";
import { BookmarkButton } from "@/components/practice/bookmark-button";
import { ReportButton } from "@/components/practice/report-button";
import { Button } from "@/components/ui/button";
import {
  clampReviewPage,
  reviewPageCount,
  reviewPageItems,
  reviewPageRange,
} from "@/lib/tests/review-pages";
import type { ReviewItem } from "@/lib/tests/review";
import { cn } from "@/lib/utils";

const stateStyles = {
  correct: "bg-green-100 text-green-900 dark:bg-green-950 dark:text-green-200",
  incorrect: "bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-200",
  unanswered: "bg-muted text-foreground",
} as const;

const stateLabels = {
  correct: "Correct",
  incorrect: "Incorrect",
  unanswered: "Skipped",
} as const;

// Stops the review's text being copied, cut, dragged out or opened in the context menu
// (R2-07, D5). It is a deterrent, not a lock: the text is in the page.
function block(event: { preventDefault: () => void }) {
  event.preventDefault();
}

// The review of a finished test, ten questions a page (R2-07, D5). Selecting and copying
// are blocked, and the questions are left out when the page is printed.
export function ReviewList({ items }: { items: ReviewItem[] }) {
  const [page, setPage] = useState(0);
  const top = useRef<HTMLDivElement>(null);
  const pages = reviewPageCount(items.length);
  const current = clampReviewPage(page, items.length);
  const { from, to } = reviewPageRange(current, items.length);
  const shown = reviewPageItems(items, current);

  function go(next: number) {
    setPage(clampReviewPage(next, items.length));
    top.current?.scrollIntoView({ block: "start" });
  }

  const pager = (label: string) =>
    pages > 1 ? (
      <nav
        aria-label={label}
        className="flex flex-wrap items-center gap-2 print:hidden"
      >
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="max-md:h-11"
          disabled={current === 0}
          onClick={() => go(current - 1)}
        >
          Previous
        </Button>
        {Array.from({ length: pages }, (_, index) => {
          const range = reviewPageRange(index, items.length);
          return (
            <Button
              key={index}
              type="button"
              variant={index === current ? "default" : "outline"}
              size="sm"
              className="max-md:h-11"
              aria-current={index === current ? "page" : undefined}
              aria-label={`Questions ${range.from} to ${range.to}`}
              onClick={() => go(index)}
            >
              {range.from}–{range.to}
            </Button>
          );
        })}
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="max-md:h-11"
          disabled={current === pages - 1}
          onClick={() => go(current + 1)}
        >
          Next
        </Button>
      </nav>
    ) : null;

  return (
    <div ref={top} className="scroll-mt-4 space-y-3">
      <p className="text-muted-foreground hidden text-sm print:block">
        The review of the questions is not printed.
      </p>
      {pages > 1 ? (
        <p
          className="text-muted-foreground text-sm print:hidden"
          aria-live="polite"
        >
          Questions {from} to {to} of {items.length}
        </p>
      ) : null}
      {pager("Review pages")}
      <ol
        className="space-y-3 select-none print:hidden"
        onCopy={block}
        onCut={block}
        onContextMenu={block}
        onDragStart={block}
      >
        {shown.map((item) => (
          <li key={item.id} className="space-y-3 rounded-lg border p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={cn(
                  "rounded px-1.5 py-0.5 text-xs font-medium",
                  stateStyles[item.state],
                )}
              >
                {stateLabels[item.state]}
              </span>
              {item.difficulty ? (
                <span className="bg-muted rounded px-1.5 py-0.5 text-xs capitalize">
                  {item.difficulty}
                </span>
              ) : null}
              {item.marked ? (
                <span className="bg-muted rounded px-1.5 py-0.5 text-xs">
                  Marked for review
                </span>
              ) : null}
            </div>
            <p className="break-words whitespace-pre-line">
              <span className="font-medium">{item.position}.</span> {item.stem}
            </p>
            <ul className="space-y-1.5">
              {item.options.map((option) => {
                const isCorrect = option.key === item.correctOption;
                const isChosen = option.key === item.selected;
                return (
                  <li
                    key={option.key}
                    className={cn(
                      "rounded-md border p-2 break-words",
                      isCorrect &&
                        "border-green-400 bg-green-50 dark:border-green-700 dark:bg-green-950/40",
                      isChosen &&
                        !isCorrect &&
                        "border-red-400 bg-red-50 dark:border-red-700 dark:bg-red-950/40",
                    )}
                  >
                    <span className="font-medium">{option.key}.</span>{" "}
                    {option.text}
                    {isCorrect ? (
                      <span className="font-medium"> (correct answer)</span>
                    ) : null}
                    {isChosen ? (
                      <span className="font-medium"> (your answer)</span>
                    ) : null}
                  </li>
                );
              })}
            </ul>
            {item.selected !== null &&
            !item.options.some((option) => option.key === item.selected) ? (
              <p className="text-muted-foreground">
                You chose option {item.selected}, which has since been removed
                from this question.
              </p>
            ) : null}
            {item.state === "unanswered" ? (
              <p className="text-muted-foreground">You skipped this one.</p>
            ) : null}
            <p className="text-muted-foreground break-words whitespace-pre-line">
              {item.explanation}
            </p>
            {item.keyChanged ? (
              <p className="text-muted-foreground">
                The answer key for this question was corrected after the test
                was marked. Your score was not changed.
              </p>
            ) : null}
            <div className="flex flex-wrap items-start gap-2">
              <BookmarkButton
                questionId={item.id}
                initialSaved={item.bookmarked}
                questionNumber={item.position}
              />
              <ReportButton
                questionId={item.id}
                initialReported={item.reported}
                questionNumber={item.position}
              />
            </div>
          </li>
        ))}
      </ol>
      {pager("Review pages, at the end")}
    </div>
  );
}
