"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  saveAnswer,
  serverClock,
  submitTest,
  type SaveOutcome,
} from "@/app/(student)/tests/actions";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { CONNECTION_ERROR, isRedirectError } from "@/lib/client-errors";
import {
  answerSummary,
  anchorFromRoundTrip,
  formatClock,
  initiallyVisited,
  navigatorState,
  remainingMs,
  retryDelayMs,
  timeWarning,
  type ClockAnchor,
  type NavigatorState,
} from "@/lib/tests/rules";
import { cn } from "@/lib/utils";

type Answer = { selected: string | null; marked: boolean };
type Question = {
  id: string;
  stem: string;
  options: { key: string; text: string }[];
};

type TestSessionProps = {
  attemptId: string;
  title: string;
  questions: Question[];
  // What the server already has (a resumed attempt).
  initialAnswers: Record<string, Answer>;
  deadlineMs: number;
  // The database's clock when the page was built: the countdown follows it, not
  // the browser's clock.
  serverNowMs: number;
};

const stateStyles: Record<NavigatorState, string> = {
  "not-visited": "border bg-background",
  "not-answered":
    "border-red-300 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950 dark:text-red-100",
  answered:
    "border-green-300 bg-green-100 text-green-900 dark:border-green-800 dark:bg-green-950 dark:text-green-100",
  marked:
    "border-purple-300 bg-purple-100 text-purple-900 dark:border-purple-800 dark:bg-purple-950 dark:text-purple-100",
  "answered-marked":
    "border-purple-400 bg-green-100 text-green-900 ring-2 ring-purple-400 dark:bg-green-950 dark:text-green-100",
};

const stateLabels: Record<NavigatorState, string> = {
  "not-visited": "not visited",
  "not-answered": "not answered",
  answered: "answered",
  marked: "marked for review",
  "answered-marked": "answered and marked for review",
};

// The timed test (section 11.3). The deadline is the database's: the clock counts
// down from the server's time, and the server decides what is still accepted. Each
// choice and each review mark is saved as it is made, in order, and retried when the
// connection fails. The final submit sends only the answers this page has changed
// and the server has not confirmed (a save that never got through must not cost an
// answer), never the whole page: a second tab that was opened earlier would
// otherwise overwrite newer answers with its old, empty ones.
export function TestSession({
  attemptId,
  title,
  questions,
  initialAnswers,
  deadlineMs,
  serverNowMs,
}: TestSessionProps) {
  const router = useRouter();
  const [answers, setAnswers] = useState(initialAnswers);
  const answersRef = useRef(initialAnswers);
  const [index, setIndex] = useState(0);
  const [visited, setVisited] = useState(() => {
    const seen = initiallyVisited(
      questions.map((q) => ({
        answered: initialAnswers[q.id]?.selected != null,
        marked: initialAnswers[q.id]?.marked === true,
      })),
    );
    if (seen.length > 0) seen[0] = true;
    return seen;
  });
  const [sync, setSync] = useState<"saved" | "saving" | "failed">("saved");
  const [remaining, setRemaining] = useState<number | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const confirmRef = useRef<HTMLDivElement>(null);
  // Answers changed on this page that the server has not confirmed yet.
  const dirty = useRef(new Set<string>());
  const flushing = useRef(false);
  const saveFailures = useRef(0);
  const submitFailures = useRef(0);
  const submitInFlight = useRef(false);
  // One pending retry at most: every failure replaces it, a new save cancels it.
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const anchor = useRef<ClockAnchor | null>(null);

  // The session ended on the server (a sign-out, a lost role): let the proxy decide.
  const leave = useCallback(() => window.location.reload(), []);

  const submit = useCallback(async () => {
    if (submitInFlight.current) return;
    submitInFlight.current = true;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const unconfirmed = [...dirty.current].map((questionId) => ({
        questionId,
        selected: answersRef.current[questionId]?.selected ?? null,
        marked: answersRef.current[questionId]?.marked ?? false,
      }));
      let result = await submitTest({ attemptId, answers: unconfirmed });
      // One entry the server refuses (a question edited during the test) must not
      // stop the test being handed in: send it again without answers, and what is
      // saved is judged.
      if (
        !result.ok &&
        result.code === "invalid_answers" &&
        unconfirmed.length > 0
      ) {
        result = await submitTest({ attemptId, answers: [] });
      }
      if (result.ok) {
        // The page now renders the finished attempt; stay "submitting" until it does.
        router.refresh();
        return;
      }
      setSubmitError(result.error);
    } catch (e) {
      if (isRedirectError(e)) return leave();
      setSubmitError(CONNECTION_ERROR);
    }
    submitFailures.current += 1;
    submitInFlight.current = false;
    setSubmitting(false);
  }, [attemptId, leave, router]);

  const flush = useCallback(async () => {
    if (flushing.current) return;
    flushing.current = true;
    if (retryTimer.current) {
      clearTimeout(retryTimer.current);
      retryTimer.current = null;
    }
    try {
      let failed = false;
      // Another pass while answers keep changing during the saves.
      do {
        for (const id of [...dirty.current]) {
          const snapshot = answersRef.current[id];
          let outcome: SaveOutcome | null = null;
          let unreachable = false;
          try {
            const result = await saveAnswer({
              attemptId,
              questionId: id,
              selected: snapshot.selected,
              marked: snapshot.marked,
            });
            if (result.ok) outcome = result.data.outcome;
          } catch (e) {
            if (isRedirectError(e)) return leave();
            unreachable = true;
          }
          if (outcome === null) {
            failed = true;
            // No connection: the rest would fail the same way. A refusal from the
            // server concerns this question only: do not hold the others back.
            if (unreachable) break;
            continue;
          }
          // The test ended while the student was answering: hand it in, which
          // closes it and shows the result.
          if (outcome !== "saved") return void submit();
          const latest = answersRef.current[id];
          if (
            latest.selected === snapshot.selected &&
            latest.marked === snapshot.marked
          ) {
            dirty.current.delete(id);
          }
        }
      } while (!failed && dirty.current.size > 0);

      if (failed) {
        saveFailures.current += 1;
        setSync("failed");
        retryTimer.current = setTimeout(
          () => void flush(),
          retryDelayMs(saveFailures.current),
        );
        return;
      }
      saveFailures.current = 0;
      setSync("saved");
    } finally {
      flushing.current = false;
    }
  }, [attemptId, leave, submit]);

  function change(questionId: string, patch: Partial<Answer>) {
    const next = {
      ...(answersRef.current[questionId] ?? { selected: null, marked: false }),
      ...patch,
    };
    answersRef.current = { ...answersRef.current, [questionId]: next };
    setAnswers(answersRef.current);
    dirty.current.add(questionId);
    setSync("saving");
    void flush();
  }

  function go(to: number) {
    if (to < 0 || to >= questions.length) return;
    setIndex(to);
    setVisited((v) => v.map((seen, i) => seen || i === to));
  }

  // The countdown, from the database's clock and the browser's monotonic timer. The
  // server's time is asked for again at once and every 30 seconds, measured over the
  // round trip: that corrects the delay in loading the page, a page restored from
  // the browser's history and slow drift. A failed call keeps the last answer.
  useEffect(() => {
    anchor.current = { serverMs: serverNowMs, perfMs: performance.now() };
    let alive = true;
    const resync = async () => {
      const sent = performance.now();
      try {
        const result = await serverClock();
        if (alive && result.ok) {
          anchor.current = anchorFromRoundTrip(
            result.data.nowMs,
            sent,
            performance.now(),
          );
        }
      } catch {
        // Offline or signed out: the saves and the submit deal with that.
      }
    };
    const tick = () => {
      if (anchor.current) {
        setRemaining(
          remainingMs(deadlineMs, anchor.current, performance.now()),
        );
      }
    };
    void resync();
    const first = setTimeout(tick, 0);
    const every = setInterval(tick, 250);
    const syncEvery = setInterval(() => void resync(), 30_000);
    return () => {
      alive = false;
      clearTimeout(first);
      clearInterval(every);
      clearInterval(syncEvery);
    };
  }, [deadlineMs, serverNowMs]);

  // Time is up: hand the test in, and keep trying while the connection is down (a
  // test that ran out of time has to be handed in; before that the student decides).
  useEffect(() => {
    if (remaining !== 0 || submitting) return;
    const id = setTimeout(
      () => void submit(),
      submitError ? retryDelayMs(submitFailures.current) : 0,
    );
    return () => clearTimeout(id);
  }, [remaining, submitting, submitError, submit]);

  useEffect(
    () => () => {
      if (retryTimer.current) clearTimeout(retryTimer.current);
    },
    [],
  );

  // The confirmation takes focus when it opens, so a keyboard or screen reader user
  // lands in it (and Escape closes it, below).
  useEffect(() => {
    if (confirming) confirmRef.current?.focus();
  }, [confirming]);

  // Closing the page with answers that are not saved yet would lose them.
  useEffect(() => {
    if (sync === "saved") return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [sync]);

  const question = questions[index];
  const current = answers[question.id] ?? { selected: null, marked: false };
  const states = questions.map((q, i) =>
    navigatorState({
      visited: visited[i] ?? false,
      answered: answers[q.id]?.selected != null,
      marked: answers[q.id]?.marked === true,
    }),
  );
  const summary = answerSummary(
    questions.map((q) => ({
      answered: answers[q.id]?.selected != null,
      marked: answers[q.id]?.marked === true,
    })),
  );
  const warning = remaining === null ? "none" : timeWarning(remaining);

  return (
    <div data-wide className="space-y-5">
      <div className="bg-background/95 sticky top-0 z-30 flex md:top-14 flex-wrap items-center justify-between gap-3 border-b py-2 backdrop-blur">
        <h1 className="min-w-0 truncate text-lg font-semibold">{title}</h1>
        <div className="flex flex-wrap items-center gap-3">
          <span
            className="text-muted-foreground text-xs"
            role="status"
            aria-live="polite"
          >
            {sync === "saved"
              ? "All answers saved"
              : sync === "saving"
                ? "Saving..."
                : "Not saved, trying again"}
          </span>
          <span
            role="timer"
            aria-label="Time left"
            className={cn(
              "rounded-md border px-3 py-1 font-mono text-lg tabular-nums",
              warning === "low" &&
                "border-amber-400 text-amber-700 dark:text-amber-300",
              warning === "critical" &&
                "border-red-500 text-red-700 dark:text-red-300",
            )}
          >
            {remaining === null ? "--:--" : formatClock(remaining)}
          </span>
          <Button
            onClick={() => setConfirming(true)}
            disabled={confirming}
            className="max-md:h-11"
          >
            Submit test
          </Button>
        </div>
      </div>
      <p className="sr-only" aria-live="assertive">
        {warning === "critical"
          ? "One minute left."
          : warning === "low"
            ? "Five minutes left."
            : ""}
      </p>

      {sync === "failed" ? (
        <Alert variant="destructive">
          <AlertDescription className="flex flex-wrap items-center gap-3">
            Your latest answers are not saved yet. Check your connection; the
            page keeps trying.
            <Button
              size="sm"
              variant="outline"
              className="max-md:h-11"
              onClick={() => void flush()}
            >
              Try now
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}

      {/* The Submit button is in the bar above, to the right of the clock (the owner,
          2026-12-15, DEC-86); the question it asks, and a failed submit, show here. */}
      <section aria-labelledby="submit" className="space-y-3">
        <h2 id="submit" className="sr-only">
          Submit
        </h2>
        {confirming ? (
          <div
            ref={confirmRef}
            tabIndex={-1}
            className="bg-card space-y-3 rounded-xl border p-4 outline-none"
            role="alertdialog"
            aria-labelledby="confirm-title"
            onKeyDown={(event) => {
              if (event.key === "Escape" && !submitting) setConfirming(false);
            }}
          >
            <p id="confirm-title" className="font-medium">
              Submit the test?
            </p>
            <p className="text-sm">
              You have answered {summary.answered} of {questions.length}{" "}
              questions
              {summary.notAnswered > 0
                ? `, ${summary.notAnswered} not answered`
                : ""}
              {summary.marked > 0
                ? `, ${summary.marked} marked for review`
                : ""}
              . You cannot change your answers after you submit.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                disabled={submitting}
                onClick={() => void submit()}
                className="max-md:h-11"
              >
                {submitting ? "Submitting..." : "Submit the test"}
              </Button>
              <Button
                variant="outline"
                disabled={submitting}
                onClick={() => setConfirming(false)}
                className="max-md:h-11"
              >
                Keep working
              </Button>
            </div>
          </div>
        ) : null}
        {submitError ? (
          <Alert variant="destructive">
            <AlertDescription>{submitError}</AlertDescription>
          </Alert>
        ) : null}
      </section>

      {/* The page uses its whole width (the owner's instructions of 2026-12-15, DEC-84
          and DEC-86): a panel with the list of questions on the left, seven to a row,
          and the question in a card that takes the rest. Below the lg width the panel
          is under the question. */}
      <div className="space-y-5 lg:grid lg:grid-cols-[19.5rem_minmax(0,1fr)] lg:items-start lg:gap-6 lg:space-y-0">
        <section
          aria-labelledby="question"
          className="bg-card space-y-5 rounded-xl border p-4 sm:p-6 lg:col-start-2 lg:row-start-1"
        >
          <p
            id="question"
            aria-live="polite"
            className="text-muted-foreground text-sm"
          >
            Question {index + 1} of {questions.length}
          </p>
          <p className="text-base font-medium break-words whitespace-pre-line sm:text-lg">
            {question.stem}
          </p>
          {/* min-w-0: see the practice session; a fieldset grows with an unbroken word. */}
          <fieldset className="min-w-0 space-y-2">
            <legend className="sr-only">Options</legend>
            {question.options.map((option) => (
              <label
                key={option.key}
                className={cn(
                  "flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm",
                  current.selected === option.key &&
                    "border-foreground bg-muted",
                )}
              >
                <input
                  type="radio"
                  name={`q-${question.id}`}
                  value={option.key}
                  checked={current.selected === option.key}
                  onChange={() => change(question.id, { selected: option.key })}
                  className="mt-0.5 size-4"
                />
                <span className="min-w-0 break-words">
                  <span className="font-medium">{option.key}.</span>{" "}
                  {option.text}
                </span>
              </label>
            ))}
          </fieldset>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              className="max-md:h-11"
              disabled={index === 0}
              onClick={() => go(index - 1)}
            >
              Previous
            </Button>
            <Button
              variant="outline"
              className="max-md:h-11"
              disabled={index === questions.length - 1}
              onClick={() => go(index + 1)}
            >
              {current.selected === null ? "Skip" : "Next"}
            </Button>
            <Button
              variant="outline"
              className="max-md:h-11"
              aria-pressed={current.marked}
              onClick={() => change(question.id, { marked: !current.marked })}
            >
              {current.marked ? "Unmark review" : "Mark for review"}
            </Button>
            <Button
              variant="ghost"
              className="max-md:h-11"
              disabled={current.selected === null}
              onClick={() => change(question.id, { selected: null })}
            >
              Clear answer
            </Button>
          </div>
        </section>

        <section
          aria-labelledby="navigator"
          className="bg-card space-y-4 rounded-xl border p-4 lg:sticky lg:top-32 lg:col-start-1 lg:row-start-1 lg:max-h-[calc(100svh-9.5rem)] lg:overflow-y-auto"
        >
          <h2 id="navigator" className="text-sm font-medium">
            Questions
          </h2>
          <ol className="flex flex-wrap gap-1.5 lg:grid lg:grid-cols-7">
            {questions.map((q, i) => (
              <li key={q.id}>
                <button
                  type="button"
                  onClick={() => go(i)}
                  aria-current={i === index ? "true" : undefined}
                  aria-label={`Question ${i + 1}, ${stateLabels[states[i]]}`}
                  className={cn(
                    "size-9 rounded-md text-xs font-medium lg:size-8",
                    stateStyles[states[i]],
                    i === index && "outline-primary outline-2 outline-offset-1",
                  )}
                >
                  {i + 1}
                </button>
              </li>
            ))}
          </ol>
          <ul className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 border-t pt-3 text-xs lg:grid lg:grid-cols-2">
            {(Object.keys(stateLabels) as NavigatorState[]).map((state) => (
              <li key={state} className="flex items-center gap-1.5">
                <span
                  aria-hidden
                  className={cn(
                    "inline-block size-3 rounded-sm",
                    stateStyles[state],
                  )}
                />
                {stateLabels[state]}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
