import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { StartTestButton } from "@/components/tests/start-test-button";
import { Button } from "@/components/ui/button";
import { isPaper, testKindLabel } from "@/lib/admin/test-rules";
import { requireUser } from "@/lib/auth/require-user";
import { createClient } from "@/lib/supabase/server";
import { finaliseExpiredAttempts } from "@/lib/tests/finalise";
import { MARKING_RULE, maxMarks } from "@/lib/tests/gpat";
import { testScopeLabel } from "@/lib/tests/rules";
import { idSchema } from "@/lib/validation/catalog";

export const metadata: Metadata = { title: "Test" };

export default async function TestDetailsPage(
  props: PageProps<"/tests/[testId]">,
) {
  const user = await requireUser();
  const parsedId = idSchema.safeParse((await props.params).testId);
  if (!parsedId.success) notFound();

  const supabase = await createClient();
  // The three reads do not depend on each other, so they run together (release 2,
  // R2-01 C). Students read published tests only (RLS), so an unpublished test is not
  // found.
  const [testResult, subscribedResult, runningResult] = await Promise.all([
    supabase
      .from("tests")
      .select(
        "id, title, description, test_type, duration_minutes, question_count, difficulty, subjects(name, is_previous_year), chapters(name, is_free)",
      )
      .eq("id", parsedId.data)
      // RLS hides unpublished tests from students, not from an admin.
      .eq("is_published", true)
      // A student's own test is made and started in one step and taken once (DEC-82):
      // it has no page to start it from again.
      .is("owner_id", null)
      .maybeSingle(),
    supabase.rpc("current_user_has_active_subscription"),
    // A test left open past its time is closed first, so it does not count as running.
    finaliseExpiredAttempts(user.id).then(() =>
      supabase
        .from("attempts")
        .select("id, tests(title)")
        .eq("user_id", user.id)
        .eq("mode", "test")
        .eq("status", "in_progress")
        .maybeSingle(),
    ),
  ]);
  const { data: test, error } = testResult;
  if (error) throw new Error(`test lookup failed: ${error.code}`);
  if (!test) notFound();

  const { data: subscribed, error: subscribedError } = subscribedResult;
  if (subscribedError) {
    throw new Error(`subscription lookup failed: ${subscribedError.code}`);
  }

  const { data: running, error: runningError } = runningResult;
  if (runningError) {
    throw new Error(`attempt lookup failed: ${runningError.code}`);
  }

  return (
    <div className="max-w-xl space-y-6">
      <div className="space-y-1">
        <Link
          href="/tests"
          className="text-muted-foreground text-sm underline-offset-4 hover:underline"
        >
          All tests
        </Link>
        <h1 className="text-2xl font-semibold">{test.title}</h1>
        {test.description ? (
          <p className="text-muted-foreground text-sm whitespace-pre-line">
            {test.description}
          </p>
        ) : null}
      </div>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-lg border p-4 text-sm">
        <dt className="text-muted-foreground">Type</dt>
        <dd>{testKindLabel(test.test_type, isPaper(test))}</dd>
        <dt className="text-muted-foreground">Covers</dt>
        <dd>
          {testScopeLabel({
            subjectName: test.subjects?.name ?? null,
            chapterName: test.chapters?.name ?? null,
          })}
        </dd>
        <dt className="text-muted-foreground">Difficulty</dt>
        <dd className="capitalize">{test.difficulty ?? "Mixed"}</dd>
        <dt className="text-muted-foreground">Questions</dt>
        <dd>{test.question_count}</dd>
        <dt className="text-muted-foreground">Time</dt>
        <dd>{test.duration_minutes} minutes</dd>
        <dt className="text-muted-foreground">Marks</dt>
        <dd>Out of {maxMarks(test.question_count)}</dd>
      </dl>

      <ul className="text-muted-foreground list-disc space-y-1 pl-5 text-sm">
        <li>Marking: {MARKING_RULE}</li>
        <li>The clock starts when you press Start and cannot be paused.</li>
        <li>
          Closing the page does not stop the clock. You can come back to the
          test until the time is up.
        </li>
        <li>
          Answers are saved as you go. You can change them until you submit.
        </li>
        <li>Correct answers and explanations are shown after the test ends.</li>
      </ul>

      {running ? (
        <div className="space-y-3 rounded-lg border p-4" role="status">
          <p className="text-sm">
            <span className="font-medium">You have a test in progress</span>
            {running.tests?.title ? `: ${running.tests.title}` : ""}. Finish it
            before you start another.
          </p>
          <Button asChild className="max-md:h-11">
            <Link href={`/attempts/${running.id}`}>Resume</Link>
          </Button>
        </div>
      ) : !subscribed && !(isPaper(test) && test.chapters?.is_free) ? (
        <div className="space-y-3 rounded-lg border p-4">
          <p className="font-medium">Tests need an active subscription.</p>
          <Button asChild className="max-md:h-11">
            <Link href="/subscribe">See the plans</Link>
          </Button>
        </div>
      ) : (
        <StartTestButton testId={test.id} />
      )}
    </div>
  );
}
