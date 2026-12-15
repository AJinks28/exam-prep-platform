import type { Metadata } from "next";
import Link from "next/link";
import { RowAction } from "@/components/admin/row-action";
import { Button } from "@/components/ui/button";
import { countMatchingQuestions } from "@/lib/admin/test-matching";
import { isPaper, testKindLabel } from "@/lib/admin/test-rules";
import { requireAdmin } from "@/lib/auth/require-user";
import { createClient } from "@/lib/supabase/server";
import { setTestPublished } from "./actions";

export const metadata: Metadata = { title: "Tests" };

// Tests are few (a handful per chapter at most), and each row needs its own
// matching count, so the list is capped. A note says so when it is.
const LIST_LIMIT = 50;

export default async function TestsPage() {
  await requireAdmin();
  const supabase = await createClient();

  const { data, count, error } = await supabase
    .from("tests")
    .select(
      "id, title, test_type, subject_id, chapter_id, difficulty, duration_minutes, question_count, is_published, subjects(name, is_previous_year), chapters(name)",
      { count: "exact" },
    )
    // Not the students' own tests (DEC-82): they are not the admin's to publish or edit.
    .is("owner_id", null)
    .order("updated_at", { ascending: false })
    .order("id")
    .limit(LIST_LIMIT);
  if (error) throw new Error(`tests lookup failed: ${error.code}`);
  const tests = data ?? [];

  // One failed count must not take the whole list (and its Publish buttons) down:
  // that row says the count is unavailable.
  const matching = await Promise.all(
    tests.map(async (test) => {
      try {
        return await countMatchingQuestions(supabase, {
          testType: test.test_type,
          subjectId: test.subject_id,
          chapterId: test.chapter_id,
          difficulty: test.difficulty,
        });
      } catch (error) {
        console.error("[page:tests-count]", (error as Error).message);
        return null;
      }
    }),
  );

  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Tests</h1>
        <Button asChild className="max-md:h-11">
          <Link href="/admin/tests/new">New test</Link>
        </Button>
      </div>

      <p className="text-muted-foreground text-sm" role="status">
        {count ?? 0} test{count === 1 ? "" : "s"}
        {(count ?? 0) > LIST_LIMIT
          ? `, showing the ${LIST_LIMIT} most recently changed`
          : ""}
      </p>

      {tests.length === 0 ? (
        <p className="text-sm">No tests yet.</p>
      ) : (
        <ul className="space-y-3">
          {tests.map((test, index) => {
            const available = matching[index] ?? null;
            const short = available !== null && available < test.question_count;
            return (
              <li
                key={test.id}
                className="flex flex-wrap items-start justify-between gap-3 rounded-lg border p-3"
              >
                <div className="min-w-0 space-y-1">
                  <Link
                    href={`/admin/tests/${test.id}`}
                    className="font-medium underline-offset-4 hover:underline"
                  >
                    {test.title}
                  </Link>
                  <p className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                    <span>{testKindLabel(test.test_type, isPaper(test))}</span>
                    <span>
                      {test.chapters?.name
                        ? `${test.subjects?.name} / ${test.chapters.name}`
                        : (test.subjects?.name ?? "All subjects")}
                    </span>
                    {test.difficulty ? (
                      <span className="capitalize">{test.difficulty}</span>
                    ) : null}
                    <span>{test.duration_minutes} min</span>
                    <span>{test.question_count} questions</span>
                    <span
                      className={
                        test.is_published
                          ? "rounded bg-green-100 px-1.5 py-0.5 text-xs text-green-900 dark:bg-green-950 dark:text-green-200"
                          : "bg-muted rounded px-1.5 py-0.5 text-xs"
                      }
                    >
                      {test.is_published ? "Published" : "Draft"}
                    </span>
                  </p>
                  <p
                    className={
                      short
                        ? "text-destructive text-sm"
                        : "text-muted-foreground text-sm"
                    }
                  >
                    {available === null
                      ? "Matching questions: count unavailable"
                      : `${available} matching question${available === 1 ? "" : "s"}`}
                    {available !== null && short
                      ? test.is_published
                        ? `, ${test.question_count - available} short: students cannot start this test`
                        : `, ${test.question_count - available} short of what it needs`
                      : ""}
                  </p>
                </div>
                <RowAction
                  action={setTestPublished}
                  fields={{
                    id: test.id,
                    publish: test.is_published ? "false" : "true",
                  }}
                  label={test.is_published ? "Unpublish" : "Publish"}
                  ariaLabel={`${test.is_published ? "Unpublish" : "Publish"} ${test.title}`}
                />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
