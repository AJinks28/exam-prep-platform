"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import {
  checkAnswer,
  finishPractice,
  type Reveal,
} from "@/app/(student)/practice/actions";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { BookmarkButton } from "@/components/practice/bookmark-button";
import { ReportButton } from "@/components/practice/report-button";
import { Button } from "@/components/ui/button";
import { CONNECTION_ERROR, isRedirectError } from "@/lib/client-errors";
import {
  answerState,
  firstUnansweredIndex,
  keyChangedSince,
} from "@/lib/practice/rules";
import { cn } from "@/lib/utils";

type SessionQuestion = {
  id: string;
  stem: string;
  // Null for a previous year question; practice never draws one (DEC-81).
  difficulty: string | null;
  options: { key: string; text: string }[];
};

type Props = {
  attemptId: string;
  // Only the question text and options. The correct option and the explanation are
  // not here: they arrive from checkAnswer, one question at a time (AC-TEST-07).
  questions: SessionQuestion[];
  // Questions already answered (a resumed session): their key is shown again.
  initialReveals: Record<string, Reveal>;
  // Questions of the session that cannot be shown now (for example the plan ended).
  unavailable: number;
  // Ids of the session's questions the student has bookmarked.
  initialBookmarks: string[];
  // Ids of the session's questions the student has an open report on.
  initialReported: string[];
};

const stateLabel = {
  unanswered: "not answered",
  correct: "correct",
  incorrect: "incorrect",
} as const;

// One question at a time (section 11.2): choose an option, press Check, read the
// explanation; skip and come back through Next, Previous or the question numbers;
// finish when done.
export function PracticeSession({
  attemptId,
  questions,
  initialReveals,
  unavailable,
  initialBookmarks,
  initialReported,
}: Props) {
  const [reveals, setReveals] = useState(initialReveals);
  // Kept here so the button shows the right state when you come back to a question.
  const [bookmarks, setBookmarks] = useState(() => new Set(initialBookmarks));
  const [reported, setReported] = useState(() => new Set(initialReported));
  const [index, setIndex] = useState(() =>
    firstUnansweredIndex(
      questions.map((q) => ({
        selected: initialReveals[q.id]?.selected ?? null,
      })),
    ),
  );
  const [choice, setChoice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmingFinish, setConfirmingFinish] = useState(false);
  const [pending, startTransition] = useTransition();

  if (questions.length === 0) {
    return (
      <div className="max-w-xl space-y-4">
        <Alert>
          <AlertDescription>
            These questions are not available right now. Your plan may have
            ended, or the questions were taken down.
          </AlertDescription>
        </Alert>
        <FinishButton attemptId={attemptId} label="Close this session" />
      </div>
    );
  }

  const question = questions[index];
  const reveal = reveals[question.id];
  const answered = questions.filter((q) => reveals[q.id]).length;
  const unansweredCount = questions.length - answered;

  function goTo(next: number) {
    setIndex(next);
    setChoice(null);
    setError(null);
    setConfirmingFinish(false);
  }

  function check() {
    if (!choice) return;
    setError(null);
    // The question the answer belongs to, fixed now: the student may move on while the
    // request is in flight, and a failure must not appear under another question.
    const questionId = question.id;
    startTransition(async () => {
      try {
        const result = await checkAnswer({
          attemptId,
          questionId,
          selected: choice,
        });
        if (result.ok) {
          setReveals((current) => ({ ...current, [questionId]: result.data }));
        } else {
          setError(result.error);
        }
      } catch (e) {
        if (isRedirectError(e)) throw e;
        setError(CONNECTION_ERROR);
      }
    });
  }

  return (
    <div data-wide className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <h1 className="text-lg font-semibold">
          Question {index + 1} of {questions.length}
        </h1>
        <span className="text-muted-foreground" role="status">
          {answered} answered
          {unavailable > 0 ? `, ${unavailable} not available` : ""}
        </span>
      </div>

      {/* On a wide screen the list of questions is a narrow column on the left of the
          question, as in a test, and the page uses its whole width (the owner's
          instructions of 2026-12-15, DEC-84 and DEC-86); below the lg width it stays
          above it. A session can hold a whole subject, so
          the column scrolls on its own. */}
      <div className="space-y-5 lg:grid lg:grid-cols-[19.5rem_minmax(0,1fr)] lg:items-start lg:gap-6 lg:space-y-0">
        <nav
          aria-label="Questions"
          className="bg-card flex max-h-44 flex-wrap content-start gap-1.5 overflow-y-auto rounded-xl border p-4 lg:sticky lg:top-20 lg:grid lg:max-h-[calc(100svh-7rem)] lg:grid-cols-7"
        >
          {questions.map((q, i) => {
            const state = answerState({
              selected: reveals[q.id]?.selected ?? null,
              isCorrect: reveals[q.id]?.isCorrect ?? null,
            });
            return (
              <button
                key={q.id}
                type="button"
                onClick={() => goTo(i)}
                disabled={pending}
                aria-label={`Question ${i + 1}, ${stateLabel[state]}`}
                aria-current={i === index ? "step" : undefined}
                className={cn(
                  "size-9 rounded-md border text-xs font-medium lg:size-8",
                  i === index && "outline-primary outline-2 outline-offset-1",
                  state === "correct" &&
                    "border-green-600 bg-green-100 text-green-900 dark:bg-green-950 dark:text-green-200",
                  state === "incorrect" &&
                    "border-red-600 bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-200",
                )}
              >
                {i + 1}
              </button>
            );
          })}
        </nav>

        <div className="min-w-0 space-y-5">
          <section
            aria-labelledby="question-text"
            className="bg-card space-y-5 rounded-xl border p-4 sm:p-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-muted-foreground text-xs capitalize">
                {question.difficulty}
              </p>
              <div className="flex flex-wrap items-start gap-2">
                <BookmarkButton
                  key={question.id}
                  questionId={question.id}
                  initialSaved={bookmarks.has(question.id)}
                  onChange={(saved) =>
                    setBookmarks((current) => {
                      const next = new Set(current);
                      if (saved) next.add(question.id);
                      else next.delete(question.id);
                      return next;
                    })
                  }
                />
                <ReportButton
                  key={`report-${question.id}`}
                  questionId={question.id}
                  initialReported={reported.has(question.id)}
                  onReported={() =>
                    setReported((current) => new Set(current).add(question.id))
                  }
                />
              </div>
            </div>
            <p
              id="question-text"
              className="text-base font-medium break-words whitespace-pre-line sm:text-lg"
            >
              {question.stem}
            </p>

            {/* min-w-0: a fieldset is as wide as its content unless told otherwise, so one long
            unbroken word would push the whole page sideways. */}
            <fieldset
              className="min-w-0 space-y-2"
              disabled={Boolean(reveal) || pending}
            >
              <legend className="sr-only">Options</legend>
              {question.options.map((option) => {
                const selected = reveal
                  ? reveal.selected === option.key
                  : choice === option.key;
                const isRight = reveal?.correctOption === option.key;
                const isWrongPick = reveal && selected && !reveal.isCorrect;
                return (
                  <label
                    key={option.key}
                    className={cn(
                      "flex min-h-11 cursor-pointer items-start gap-3 rounded-md border p-3 text-sm",
                      selected && !reveal && "border-foreground",
                      isRight &&
                        "border-green-600 bg-green-50 dark:bg-green-950/40",
                      isWrongPick &&
                        "border-red-600 bg-red-50 dark:bg-red-950/40",
                    )}
                  >
                    <input
                      type="radio"
                      name={`question-${question.id}`}
                      value={option.key}
                      checked={selected}
                      onChange={() => setChoice(option.key)}
                      className="mt-0.5 size-4"
                    />
                    <span className="min-w-0 flex-1 break-words">
                      <span className="font-medium">{option.key}.</span>{" "}
                      {option.text}
                      {isRight ? (
                        <span className="ml-2 font-medium text-green-800 dark:text-green-300">
                          Correct answer
                        </span>
                      ) : null}
                      {isWrongPick ? (
                        <span className="ml-2 font-medium text-red-800 dark:text-red-300">
                          Your answer
                        </span>
                      ) : null}
                    </span>
                  </label>
                );
              })}
            </fieldset>

            {reveal ? (
              <div
                className="space-y-2 rounded-md bg-muted p-3 text-sm"
                role="status"
              >
                <p className="font-medium">
                  {reveal.isCorrect
                    ? "Correct."
                    : `Not quite. The correct answer is ${reveal.correctOption}.`}
                </p>
                <p className="break-words whitespace-pre-line">
                  {reveal.explanation}
                </p>
                {keyChangedSince(reveal) ? (
                  <p className="text-muted-foreground">
                    The answer key for this question was corrected after you
                    answered. Your score for this session was not changed.
                  </p>
                ) : null}
              </div>
            ) : (
              <Button
                onClick={check}
                disabled={!choice || pending}
                className="max-md:h-11"
              >
                {pending ? "Checking..." : "Check"}
              </Button>
            )}

            {error ? (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}
          </section>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              onClick={() => goTo(index - 1)}
              disabled={index === 0 || pending}
              className="max-md:h-11"
            >
              Previous
            </Button>
            <Button
              variant="outline"
              onClick={() => goTo(index + 1)}
              disabled={index === questions.length - 1 || pending}
              className="max-md:h-11"
            >
              {reveal ? "Next" : "Skip"}
            </Button>
            <Button
              variant="ghost"
              onClick={() => setConfirmingFinish(true)}
              disabled={pending}
              className="ml-auto max-md:h-11"
            >
              Finish session
            </Button>
          </div>

          {confirmingFinish ? (
            <div
              className="space-y-3 rounded-lg border p-4 text-sm"
              role="alertdialog"
              aria-label="Finish the session"
            >
              <p>
                {unansweredCount === 0
                  ? "You have answered every question."
                  : `${unansweredCount} question${unansweredCount === 1 ? " is" : "s are"} not answered and will count as skipped.`}{" "}
                Finish the session and see your summary?
              </p>
              <div className="flex flex-wrap gap-2">
                <FinishButton attemptId={attemptId} label="Yes, finish" />
                <Button
                  variant="outline"
                  onClick={() => setConfirmingFinish(false)}
                  className="max-md:h-11"
                >
                  Keep practicing
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

// Closes the session. The server action refreshes the page, which then shows the
// summary instead of the questions.
function FinishButton({
  attemptId,
  label,
}: {
  attemptId: string;
  label: string;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="space-y-2">
      <Button
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            try {
              const result = await finishPractice(attemptId);
              if (!result.ok) setError(result.error);
            } catch (e) {
              if (isRedirectError(e)) throw e;
              setError(CONNECTION_ERROR);
            }
          })
        }
        className="max-md:h-11"
      >
        {pending ? "Finishing..." : label}
      </Button>
      {error ? (
        <p className="text-destructive text-sm" role="alert">
          {error}{" "}
          <Link href="/practice" className="underline">
            Back to practice
          </Link>
        </p>
      ) : null}
    </div>
  );
}
