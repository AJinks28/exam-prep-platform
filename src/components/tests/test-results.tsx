import Link from "next/link";
import { BookmarkButton } from "@/components/practice/bookmark-button";
import { ReportButton } from "@/components/practice/report-button";
import { Button } from "@/components/ui/button";
import { accuracyPercent } from "@/lib/practice/rules";
import { marksFor, MARKING_RULE, maxMarks } from "@/lib/tests/gpat";
import type { ReviewItem } from "@/lib/tests/review";
import { cn } from "@/lib/utils";

type Props = {
  title: string;
  expired: boolean;
  // The counts stored when the test was closed.
  total: number;
  correct: number;
  incorrect: number;
  skipped: number;
  items: ReviewItem[];
  unavailable: number;
  // The plan has ended: the counts stay, the review of the questions does not (DEC-61).
  reviewHidden?: boolean;
};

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

// The result of a finished test (AC-TEST-06): the score, the counts, and a review of
// every question with the student's answer, the correct answer, the explanation and
// the difficulty. The test is over, so the key of a skipped question is shown too.
export function TestResults({
  title,
  expired,
  total,
  correct,
  incorrect,
  skipped,
  items,
  unavailable,
  reviewHidden = false,
}: Props) {
  const figures = [
    { label: "Correct", value: String(correct) },
    { label: "Incorrect", value: String(incorrect) },
    { label: "Skipped", value: String(skipped) },
    { label: "Accuracy", value: `${accuracyPercent(correct, incorrect)}%` },
  ];

  return (
    <div className="max-w-2xl space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">{title}</h1>
        <p className="text-muted-foreground text-sm">
          {expired
            ? "The time ran out. The answers you had saved were marked."
            : "Your test was submitted."}{" "}
          Accuracy counts the questions you answered; skipped ones are left out.
        </p>
      </div>

      <div className="space-y-1 rounded-lg border p-4">
        <p className="text-muted-foreground text-xs">Marks</p>
        <p className="text-4xl font-semibold">
          {marksFor(correct, incorrect)}{" "}
          <span className="text-muted-foreground text-xl">
            out of {maxMarks(total)}
          </span>
        </p>
        <p className="text-muted-foreground text-xs">{MARKING_RULE}</p>
      </div>

      <div className="space-y-1 rounded-lg border p-4">
        <p className="text-muted-foreground text-xs">Score</p>
        <p className="text-4xl font-semibold">
          {correct}{" "}
          <span className="text-muted-foreground text-xl">of {total}</span>
        </p>
      </div>

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {figures.map((figure) => (
          <div key={figure.label} className="rounded-lg border p-3">
            <dt className="text-muted-foreground text-xs">{figure.label}</dt>
            <dd className="text-2xl font-semibold">{figure.value}</dd>
          </div>
        ))}
      </dl>

      <div className="flex flex-wrap gap-3">
        <Button asChild className="max-md:h-11">
          <Link href="/tests">Back to tests</Link>
        </Button>
      </div>

      {unavailable > 0 ? (
        <p className="text-muted-foreground text-sm">
          {unavailable} question{unavailable === 1 ? " is" : "s are"} not shown
          here because {unavailable === 1 ? "it is" : "they are"} not available
          any more.
        </p>
      ) : null}

      {reviewHidden ? (
        <section
          aria-labelledby="review"
          className="space-y-3 rounded-lg border p-4"
        >
          <h2 id="review" className="text-lg font-semibold">
            Review
          </h2>
          <p className="text-sm">
            Your plan has ended, so the review of the questions and their
            explanations is hidden for now. Your score stays, and the review
            comes back when you renew.
          </p>
          <Button asChild className="max-md:h-11">
            <Link href="/subscribe">See the plans</Link>
          </Button>
        </section>
      ) : (
        <section aria-labelledby="review" className="space-y-3">
          <h2 id="review" className="text-lg font-semibold">
            Review
          </h2>
          <ol className="space-y-3">
            {items.map((item) => (
              <li
                key={item.id}
                className="space-y-3 rounded-lg border p-3 text-sm"
              >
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
                  <span className="font-medium">{item.position}.</span>{" "}
                  {item.stem}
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
                    You chose option {item.selected}, which has since been
                    removed from this question.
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
                    The answer key for this question was corrected after the
                    test was marked. Your score was not changed.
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
        </section>
      )}
    </div>
  );
}
