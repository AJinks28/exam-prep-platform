import Link from "next/link";
import { BookmarkButton } from "@/components/practice/bookmark-button";
import { ReportButton } from "@/components/practice/report-button";
import { Button } from "@/components/ui/button";
import type { Reveal } from "@/app/(student)/practice/actions";
import { accuracyPercent, keyChangedSince } from "@/lib/practice/rules";

export type SummaryItem = {
  id: string;
  position: number;
  stem: string;
  difficulty: string | null;
  options: { key: string; text: string }[];
  // Null when the question was skipped (never answered): its key is not shown.
  reveal: Reveal | null;
  bookmarked: boolean;
  // The student has an open report on this question.
  reported: boolean;
};

type Props = {
  // The counts stored when the session was finished.
  total: number;
  correct: number;
  incorrect: number;
  skipped: number;
  items: SummaryItem[];
  unavailable: number;
};

const optionText = (item: SummaryItem, key: string) =>
  item.options.find((option) => option.key === key)?.text ?? "";

// The end-of-session summary (section 11.2): correct, incorrect, skipped, accuracy by
// the section 8 formula, and a review of the answered questions.
export function PracticeSummary({
  total,
  correct,
  incorrect,
  skipped,
  items,
  unavailable,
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
        <h1 className="text-2xl font-semibold">Practice summary</h1>
        <p className="text-muted-foreground text-sm">
          {total} question{total === 1 ? "" : "s"} in this session. Accuracy
          counts the questions you answered; skipped ones are left out.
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
          <Link href="/practice">Practice again</Link>
        </Button>
      </div>

      {unavailable > 0 ? (
        <p className="text-muted-foreground text-sm">
          {unavailable} question{unavailable === 1 ? " is" : "s are"} not shown
          here because they are not available to you right now.
        </p>
      ) : null}

      <section aria-labelledby="review" className="space-y-3">
        <h2 id="review" className="text-lg font-semibold">
          Your questions
        </h2>
        <ol className="space-y-3">
          {items.map((item) => (
            <li
              key={item.id}
              className="space-y-2 rounded-lg border p-3 text-sm"
            >
              <p className="break-words whitespace-pre-line">
                <span className="font-medium">{item.position}.</span>{" "}
                {item.stem}
              </p>
              {item.reveal ? (
                <>
                  <p className="break-words">
                    <span className="font-medium">
                      {item.reveal.isCorrect ? "Correct" : "Incorrect"}.
                    </span>{" "}
                    Your answer: {item.reveal.selected}.{" "}
                    {optionText(item, item.reveal.selected)}
                  </p>
                  {item.reveal.isCorrect ? null : (
                    <p className="break-words">
                      Correct answer: {item.reveal.correctOption}.{" "}
                      {optionText(item, item.reveal.correctOption)}
                    </p>
                  )}
                  <p className="text-muted-foreground break-words whitespace-pre-line">
                    {item.reveal.explanation}
                  </p>
                  {keyChangedSince(item.reveal) ? (
                    <p className="text-muted-foreground">
                      The answer key for this question was corrected after you
                      answered. Your score for this session was not changed.
                    </p>
                  ) : null}
                </>
              ) : (
                <p className="text-muted-foreground">Skipped.</p>
              )}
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
    </div>
  );
}
