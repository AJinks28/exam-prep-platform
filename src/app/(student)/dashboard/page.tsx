import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ProgressBar } from "@/components/dashboard/progress-bar";
import { Button } from "@/components/ui/button";
import { requireUser } from "@/lib/auth/require-user";
import { referralSummaryText } from "@/lib/referrals";
import { loadReferralSummary } from "@/lib/referrals-load";
import { loadDashboardStats } from "@/lib/dashboard/load-stats";
import {
  historyEntries,
  progressPercent,
  subscriptionLine,
} from "@/lib/dashboard/rules";
import { formatDateIst } from "@/lib/format";
import { accuracyPercent } from "@/lib/practice/rules";
import { marksFor, maxMarks } from "@/lib/tests/gpat";
import { createClient } from "@/lib/supabase/server";
import { finaliseExpiredAttempts } from "@/lib/tests/finalise";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Dashboard" };

const HISTORY_SHOWN = 10;
const TESTS_SHOWN = 5;

const attemptColumns =
  "id, mode, started_at, total_questions, correct_count, incorrect_count, tests(title)";

// The student's dashboard (section 11.5, AC-TEST-09): subscription, totals and
// accuracy, progress overall and per subject, recent tests, bookmarks and the
// performance history. The totals come from one database function (the judged
// answers are not readable by students); the lists are the student's own attempts,
// named by user id because RLS lets an admin read everyone's.
export default async function DashboardPage() {
  const user = await requireUser();
  // The student's own numbers and plan: an admin has neither, their home is the console.
  if (user.role === "admin") redirect("/admin");
  const supabase = await createClient();

  // A test whose time ran out in a closed browser is finished now: only finished
  // attempts count, and nothing else would finish it until the student opens it.
  await finaliseExpiredAttempts(user.id);

  const finished = () =>
    supabase
      .from("attempts")
      .select(attemptColumns)
      .eq("user_id", user.id)
      .in("status", ["submitted", "expired"])
      .order("started_at", { ascending: false });

  const [stats, recentTests, history, bookmarks, referral] = await Promise.all([
    loadDashboardStats(user.id),
    finished().eq("mode", "test").limit(TESTS_SHOWN),
    finished().limit(HISTORY_SHOWN),
    supabase
      .from("bookmarks")
      .select("question_id", { count: "exact", head: true })
      .eq("user_id", user.id),
    loadReferralSummary(user.id),
  ]);
  for (const result of [recentTests, history, bookmarks]) {
    if (result.error) {
      throw new Error(`dashboard lookup failed: ${result.error.code}`);
    }
  }

  const plan = subscriptionLine(stats.subscription);
  const overall = progressPercent(
    stats.answered_questions,
    stats.published_questions,
  );
  const figures = [
    { label: "MCQs attempted", value: String(stats.attempted) },
    { label: "Correct", value: String(stats.correct) },
    { label: "Incorrect", value: String(stats.incorrect) },
    {
      label: "Accuracy",
      value: `${accuracyPercent(stats.correct, stats.incorrect)}%`,
    },
  ];
  const entries = historyEntries(
    (history.data ?? []).map((attempt) => ({
      id: attempt.id,
      mode: attempt.mode,
      startedAt: attempt.started_at,
      correct: attempt.correct_count,
      incorrect: attempt.incorrect_count,
      total: attempt.total_questions,
      testTitle: attempt.tests?.title ?? null,
    })),
  );
  const savedCount = bookmarks.count ?? 0;

  return (
    <div className="max-w-3xl space-y-8">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">Hello, {user.fullName}</h1>
        <p className="text-muted-foreground text-sm">
          Your progress at a glance.
        </p>
      </div>

      <section
        aria-labelledby="plan"
        className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4"
      >
        <div className="space-y-1">
          <h2 id="plan" className="text-sm font-medium">
            Subscription
          </h2>
          <p
            className={cn(
              "text-sm",
              plan.tone === "ended" && "text-muted-foreground",
            )}
          >
            {plan.text}
          </p>
        </div>
        {plan.tone === "active" ? (
          <div className="flex flex-wrap gap-2">
            <Button asChild className="max-md:h-11">
              <Link href="/practice">Practice</Link>
            </Button>
            <Button asChild variant="outline" className="max-md:h-11">
              <Link href="/tests">Take a test</Link>
            </Button>
          </div>
        ) : (
          <Button asChild className="max-md:h-11">
            <Link href="/subscribe">See the plans</Link>
          </Button>
        )}
      </section>

      <section aria-labelledby="numbers" className="space-y-3">
        <h2 id="numbers" className="text-lg font-semibold">
          Your numbers
        </h2>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {figures.map((figure) => (
            <div key={figure.label} className="rounded-lg border p-3">
              <dt className="text-muted-foreground text-xs">{figure.label}</dt>
              <dd className="text-2xl font-semibold">{figure.value}</dd>
            </div>
          ))}
        </dl>
        <p className="text-muted-foreground text-xs">
          Counts finished practice sessions and tests. Accuracy leaves out
          questions you skipped.
        </p>
        <div className="space-y-2 rounded-lg border p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-sm font-medium">Overall progress</h3>
            <p className="text-sm">
              {overall}%{" "}
              <span className="text-muted-foreground">
                ({stats.answered_questions} of {stats.published_questions}{" "}
                questions answered at least once)
              </span>
            </p>
          </div>
          <ProgressBar percent={overall} label="Overall progress" />
        </div>
      </section>

      <section aria-labelledby="subjects" className="space-y-3">
        <h2 id="subjects" className="text-lg font-semibold">
          Subjects
        </h2>
        {stats.subjects.length === 0 ? (
          <p className="text-sm">No subjects yet.</p>
        ) : (
          // Every subject of the bank is listed, so the list scrolls in its own box
          // instead of pushing the rest of the page down (DEC-84). Focusable, so the
          // keyboard can scroll it.
          <ul
            tabIndex={0}
            aria-labelledby="subjects"
            className="max-h-96 space-y-3 overflow-y-auto rounded-lg border p-3"
          >
            {stats.subjects.map((subject) => {
              const percent = progressPercent(subject.answered, subject.total);
              return (
                <li
                  key={subject.id}
                  className="space-y-2 rounded-lg border p-3"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="font-medium">{subject.name}</span>
                    <span className="text-sm">
                      {percent}%{" "}
                      <span className="text-muted-foreground">
                        ({subject.answered} of {subject.total})
                      </span>
                    </span>
                  </div>
                  <ProgressBar
                    percent={percent}
                    label={`${subject.name} progress`}
                  />
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-labelledby="tests" className="space-y-3">
        <h2 id="tests" className="text-lg font-semibold">
          Recent tests
        </h2>
        {(recentTests.data ?? []).length === 0 ? (
          <p className="text-sm">
            You have not finished a test yet.{" "}
            {plan.tone === "active" ? (
              <Link href="/tests" className="underline">
                See the tests
              </Link>
            ) : null}
          </p>
        ) : (
          <ul className="divide-y rounded-lg border text-sm">
            {(recentTests.data ?? []).map((attempt) => (
              <li
                key={attempt.id}
                className="flex flex-wrap items-center justify-between gap-2 p-3"
              >
                <span>
                  <span className="font-medium">
                    {attempt.tests?.title ?? "A test"}
                  </span>
                  {", "}
                  {formatDateIst(attempt.started_at)}
                  {": "}
                  {attempt.correct_count} of {attempt.total_questions} correct (
                  {accuracyPercent(
                    attempt.correct_count,
                    attempt.incorrect_count,
                  )}
                  % accuracy),{" "}
                  {marksFor(attempt.correct_count, attempt.incorrect_count)} of{" "}
                  {maxMarks(attempt.total_questions)} marks
                </span>
                <Link
                  href={`/results/${attempt.id}`}
                  className="py-2 underline max-md:inline-flex max-md:min-h-11 max-md:items-center"
                >
                  Result
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="history" className="space-y-3">
        <h2 id="history" className="text-lg font-semibold">
          Performance history
        </h2>
        {entries.length === 0 ? (
          <p className="text-sm">
            Finish a practice session or a test to see how you are doing.
          </p>
        ) : (
          <>
            <p className="text-muted-foreground text-xs">
              Your last {entries.length} finished session
              {entries.length === 1 ? "" : "s"}, newest first. The bar is the
              accuracy.
            </p>
            <ul className="space-y-2">
              {entries.map((entry) => (
                <li key={entry.id} className="space-y-1 rounded-lg border p-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                    <span>
                      <span className="font-medium">{entry.label}</span>
                      <span className="text-muted-foreground">
                        {", "}
                        {entry.date}
                      </span>
                    </span>
                    <Link
                      href={entry.href}
                      className="py-2 underline max-md:inline-flex max-md:min-h-11 max-md:items-center"
                    >
                      Open
                    </Link>
                  </div>
                  <div className="flex items-center gap-3">
                    <ProgressBar
                      percent={entry.accuracy}
                      label={`${entry.label}, ${entry.date}: accuracy`}
                    />
                    <span className="w-28 shrink-0 text-right text-xs">
                      {entry.answered === 0
                        ? "Nothing answered"
                        : `${entry.accuracy}% of ${entry.answered}`}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <section
        aria-labelledby="saved"
        className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4"
      >
        <div className="space-y-1">
          <h2 id="saved" className="text-sm font-medium">
            Bookmarks
          </h2>
          <p className="text-sm">
            {savedCount === 0
              ? "You have not saved any questions."
              : `${savedCount} saved question${savedCount === 1 ? "" : "s"}`}
          </p>
        </div>
        <Button asChild variant="outline" className="max-md:h-11">
          <Link href="/bookmarks">Open bookmarks</Link>
        </Button>
      </section>

      <section
        aria-labelledby="referral"
        className="space-y-2 rounded-lg border p-4"
      >
        <h2 id="referral" className="text-sm font-medium">
          Your referral code
        </h2>
        <p className="font-mono text-lg font-semibold tracking-widest">
          {referral.code}
        </p>
        <p className="text-sm">
          Share this code with a friend. They enter it in the Referral code box
          when they register.
        </p>
        <p className="text-muted-foreground text-sm">
          {referralSummaryText(referral.joined, referral.paid)}
        </p>
      </section>
    </div>
  );
}
