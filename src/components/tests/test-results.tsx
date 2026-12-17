import Link from "next/link";
import { ReviewList } from "@/components/tests/review-list";
import { Button } from "@/components/ui/button";
import { accuracyPercent } from "@/lib/practice/rules";
import { marksFor, MARKING_RULE, maxMarks } from "@/lib/tests/gpat";
import type { ReviewItem } from "@/lib/tests/review";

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

// The result of a finished test (AC-TEST-06): the score, the counts, and a review of
// every question with the student's answer, the correct answer, the explanation and
// the difficulty, ten a page (R2-07). The test is over, so the key of a skipped question
// is shown too.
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
          <ReviewList items={items} />
        </section>
      )}
    </div>
  );
}
