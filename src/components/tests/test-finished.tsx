import Link from "next/link";
import { Button } from "@/components/ui/button";
import { accuracyPercent } from "@/lib/practice/rules";

// What a student sees of a test that has ended: the counts, never the answer key.
// (The per-question review with the correct answers is the results page, W3-03.)
export function TestFinished({
  title,
  expired,
  total,
  correct,
  incorrect,
  skipped,
}: {
  title: string;
  expired: boolean;
  total: number;
  correct: number;
  incorrect: number;
  skipped: number;
}) {
  return (
    <div className="max-w-xl space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">{title}</h1>
        <p className="text-muted-foreground text-sm">
          {expired
            ? "The time ran out. The answers you had saved were marked."
            : "Your test was submitted."}
        </p>
      </div>
      <div className="space-y-1 rounded-lg border p-4">
        <p className="text-3xl font-semibold">
          {correct}{" "}
          <span className="text-muted-foreground text-lg">of {total}</span>
        </p>
        <p className="text-muted-foreground text-sm">
          Accuracy {accuracyPercent(correct, incorrect)}%
        </p>
      </div>
      <dl className="grid grid-cols-3 gap-3 text-center text-sm">
        <div className="rounded-lg border p-3">
          <dt className="text-muted-foreground">Correct</dt>
          <dd className="text-lg font-semibold">{correct}</dd>
        </div>
        <div className="rounded-lg border p-3">
          <dt className="text-muted-foreground">Incorrect</dt>
          <dd className="text-lg font-semibold">{incorrect}</dd>
        </div>
        <div className="rounded-lg border p-3">
          <dt className="text-muted-foreground">Skipped</dt>
          <dd className="text-lg font-semibold">{skipped}</dd>
        </div>
      </dl>
      <Button asChild className="max-md:h-11">
        <Link href="/tests">Back to tests</Link>
      </Button>
    </div>
  );
}
