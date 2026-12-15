import type { Metadata } from "next";
import Link from "next/link";
import { OwnTestForm } from "@/components/tests/own-test-form";
import { Button } from "@/components/ui/button";
import {
  isPaper,
  newestPaperFirst,
  testKindLabel,
  type TestType,
} from "@/lib/admin/test-rules";
import { requireUser } from "@/lib/auth/require-user";
import { formatDateIst } from "@/lib/format";
import { accuracyPercent } from "@/lib/practice/rules";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { createClient } from "@/lib/supabase/server";
import { testScopeLabel } from "@/lib/tests/rules";
import { finaliseExpiredAttempts } from "@/lib/tests/finalise";
import { GPAT } from "@/lib/tests/gpat";
import { ownTestsLeft, ownTestsLeftText } from "@/lib/tests/own";
import { countOwnTestsMade } from "@/lib/tests/own-made";

export const metadata: Metadata = { title: "Tests" };

type ListedTest = {
  id: string;
  title: string;
  test_type: TestType;
  duration_minutes: number;
  question_count: number;
  difficulty: string | null;
  subjects: { name: string; is_previous_year: boolean } | null;
  chapters: { name: string } | null;
};

// One list of tests. The previous year papers and the other tests are two lists
// under their own headings (DEC-81); a paper's line says what it is, not its chapter,
// which is the paper's own name again.
function TestList({ tests }: { tests: readonly ListedTest[] }) {
  return (
    <ul className="space-y-3">
      {tests.map((test) => {
        const paper = isPaper(test);
        return (
          <li key={test.id} className="space-y-2 rounded-lg border p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <Link
                  href={`/tests/${test.id}`}
                  className="font-medium underline-offset-4 hover:underline max-md:inline-flex max-md:min-h-11 max-md:items-center"
                >
                  {test.title}
                </Link>
                <p className="text-muted-foreground flex flex-wrap gap-x-3 gap-y-1 text-sm">
                  <span>{testKindLabel(test.test_type, paper)}</span>
                  {paper ? null : (
                    <span>
                      {testScopeLabel({
                        subjectName: test.subjects?.name ?? null,
                        chapterName: test.chapters?.name ?? null,
                      })}
                    </span>
                  )}
                  {test.difficulty ? (
                    <span className="capitalize">{test.difficulty}</span>
                  ) : null}
                  <span>{test.duration_minutes} min</span>
                  <span>{test.question_count} questions</span>
                </p>
              </div>
              <Button asChild variant="outline" className="max-md:h-11">
                <Link href={`/tests/${test.id}`}>Details</Link>
              </Button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export default async function TestsPage() {
  const user = await requireUser();
  const supabase = await createClient();

  // A test whose time ran out in a closed browser is finished now, so it is neither
  // shown as running nor in the way of the next one. Before the subscription check:
  // a plan that ends mid-test must not hide the test that is still running.
  await finaliseExpiredAttempts(user.id);

  // Section 11.1: tests need an active subscription. The database enforces it as
  // well (the start function).
  const { data: subscribed, error: subscribedError } = await supabase.rpc(
    "current_user_has_active_subscription",
  );
  if (subscribedError) {
    throw new Error(`subscription lookup failed: ${subscribedError.code}`);
  }
  if (!subscribed) {
    const { data: unfinished, error: unfinishedError } = await supabase
      .from("attempts")
      .select("id, tests(title)")
      .eq("user_id", user.id)
      .eq("mode", "test")
      .eq("status", "in_progress")
      .maybeSingle();
    if (unfinishedError) {
      throw new Error(`attempt lookup failed: ${unfinishedError.code}`);
    }
    return (
      <div className="max-w-xl space-y-4">
        <h1 className="text-2xl font-semibold">Tests</h1>
        {unfinished ? (
          <div
            className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4"
            role="status"
          >
            <p className="text-sm">
              <span className="font-medium">You have a test in progress</span>
              {unfinished.tests?.title ? `: ${unfinished.tests.title}` : ""}.
              Your plan has ended, but you can finish this test.
            </p>
            <Button asChild className="max-md:h-11">
              <Link href={`/attempts/${unfinished.id}`}>Resume</Link>
            </Button>
          </div>
        ) : null}
        <div className="space-y-3 rounded-lg border p-4">
          <p className="font-medium">Tests need an active subscription.</p>
          <p className="text-muted-foreground text-sm">
            Choose a plan to take timed tests and see your results.
          </p>
          <Button asChild className="max-md:h-11">
            <Link href="/subscribe">See the plans</Link>
          </Button>
        </div>
      </div>
    );
  }

  const [tests, running, recent, subjects, chapters, madeToday] =
    await Promise.all([
      fetchAll((from, to) =>
        supabase
          .from("tests")
          .select(
            "id, title, description, test_type, duration_minutes, question_count, difficulty, subjects(name, is_previous_year), chapters(name)",
          )
          // RLS hides unpublished tests from students, not from an admin.
          .eq("is_published", true)
          // The student's own tests are made and taken once below, not listed (DEC-82).
          .is("owner_id", null)
          .order("title")
          .order("id")
          .range(from, to),
      ),
      supabase
        .from("attempts")
        .select("id, tests(title)")
        .eq("user_id", user.id)
        .eq("mode", "test")
        .eq("status", "in_progress")
        .maybeSingle(),
      supabase
        .from("attempts")
        .select(
          "id, status, started_at, total_questions, correct_count, incorrect_count, tests(title)",
        )
        .eq("user_id", user.id)
        .eq("mode", "test")
        .neq("status", "in_progress")
        .order("started_at", { ascending: false })
        .limit(5),
      // What a student can make their own test from: the subjects and chapters offered
      // for practice (active, and not the previous-year subject).
      fetchAll((from, to) =>
        supabase
          .from("subjects")
          .select("id, name")
          .eq("is_previous_year", false)
          .order("display_order")
          .order("name")
          .order("id")
          .range(from, to),
      ),
      fetchAll((from, to) =>
        supabase
          .from("chapters")
          .select("id, subject_id, name")
          .order("display_order")
          .order("name")
          .order("id")
          .range(from, to),
      ),
      countOwnTestsMade(supabase, user.id),
    ]);
  if (running.error) {
    throw new Error(`attempt lookup failed: ${running.error.code}`);
  }
  if (recent.error) {
    throw new Error(`attempts lookup failed: ${recent.error.code}`);
  }

  const papers = newestPaperFirst(tests.filter(isPaper));
  const others = tests.filter((test) => !isPaper(test));

  return (
    <div className="space-y-8">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">Tests</h1>
        <p className="text-muted-foreground text-sm">
          Timed tests. The clock starts when you press Start and keeps running
          if you close the page.
        </p>
      </div>

      {running.data ? (
        <div
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4"
          role="status"
        >
          <p className="text-sm">
            <span className="font-medium">You have a test in progress</span>
            {running.data.tests?.title ? `: ${running.data.tests.title}` : ""}
          </p>
          <Button asChild className="max-md:h-11">
            <Link href={`/attempts/${running.data.id}`}>Resume</Link>
          </Button>
        </div>
      ) : null}

      {tests.length === 0 ? (
        <p className="text-sm">No tests are available yet.</p>
      ) : papers.length === 0 ? (
        <TestList tests={others} />
      ) : (
        <>
          <section aria-labelledby="papers" className="space-y-3">
            <div className="space-y-1">
              <h2 id="papers" className="text-lg font-semibold">
                Previous Year Papers
              </h2>
              <p className="text-muted-foreground text-sm">
                Each paper has its own questions, in the paper&apos;s order, and
                its own length and time.
              </p>
            </div>
            <TestList tests={papers} />
          </section>
          {others.length > 0 ? (
            <section aria-labelledby="other-tests" className="space-y-3">
              <h2 id="other-tests" className="text-lg font-semibold">
                Mock, Subject and Chapter Tests
              </h2>
              <TestList tests={others} />
            </section>
          ) : null}
        </>
      )}

      <section aria-labelledby="own-test" className="space-y-3">
        <div className="space-y-1">
          <h2 id="own-test" className="text-lg font-semibold">
            Make Your Own Test
          </h2>
          <p className="text-muted-foreground max-w-xl text-sm">
            Choose what the test covers. You get {GPAT.questionCount} questions
            picked at random and {GPAT.durationMinutes} minutes, marked like
            every other test. It starts at once, and you take it one time.
          </p>
          <p className="text-sm" role="status">
            {ownTestsLeftText(madeToday)}
          </p>
        </div>
        <OwnTestForm
          subjects={subjects}
          chapters={chapters
            .filter((chapter) =>
              subjects.some((subject) => subject.id === chapter.subject_id),
            )
            .map((chapter) => ({
              id: chapter.id,
              subjectId: chapter.subject_id,
              name: chapter.name,
            }))}
          canMake={ownTestsLeft(madeToday) > 0}
        />
      </section>

      {recent.data && recent.data.length > 0 ? (
        <section aria-labelledby="recent" className="max-w-xl space-y-3">
          <h2 id="recent" className="text-lg font-semibold">
            Your recent tests
          </h2>
          <ul className="divide-y rounded-lg border text-sm">
            {recent.data.map((attempt) => (
              <li
                key={attempt.id}
                className="flex flex-wrap items-center justify-between gap-2 p-3"
              >
                <span>
                  {attempt.tests?.title ?? "A test"}
                  {", "}
                  {formatDateIst(attempt.started_at)}
                  {": "}
                  {attempt.correct_count} of {attempt.total_questions} correct (
                  {accuracyPercent(
                    attempt.correct_count,
                    attempt.incorrect_count,
                  )}
                  % accuracy)
                  {attempt.status === "expired" ? ", time ran out" : ""}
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
        </section>
      ) : null}
    </div>
  );
}
