import type { Metadata } from "next";
import Link from "next/link";
import { PaperGrid } from "@/components/tests/paper-grid";
import { Button } from "@/components/ui/button";
import { isPaper, newestPaperFirst } from "@/lib/admin/test-rules";
import { requireUser } from "@/lib/auth/require-user";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { createClient } from "@/lib/supabase/server";
import { finaliseExpiredAttempts } from "@/lib/tests/finalise";

export const metadata: Metadata = { title: "Previous Year Papers" };

// The previous year papers, on a page of their own (DEC-81; the owner's instruction of
// 2026-12-15, DEC-84), newest first. A paper is started from its own page under /tests,
// like every test, and is taken and marked the same way.
export default async function PapersPage() {
  const user = await requireUser();
  const supabase = await createClient();

  // A test whose time ran out in a closed browser is finished now, so it is not shown
  // as running. Before the subscription check, as on the Tests page.
  await finaliseExpiredAttempts(user.id);

  const { data: subscribed, error: subscribedError } = await supabase.rpc(
    "current_user_has_active_subscription",
  );
  if (subscribedError) {
    throw new Error(`subscription lookup failed: ${subscribedError.code}`);
  }
  if (!subscribed) {
    // Without a plan a student takes the papers whose chapter is marked free (DEC-87).
    const free = newestPaperFirst(
      (
        await fetchAll((from, to) =>
          supabase
            .from("tests")
            .select(
              "id, title, test_type, subjects!inner(is_previous_year), chapters!inner(is_free)",
            )
            .eq("is_published", true)
            .is("owner_id", null)
            .eq("test_type", "chapter")
            .eq("subjects.is_previous_year", true)
            .eq("chapters.is_free", true)
            .order("title")
            .order("id")
            .range(from, to),
        )
      ).filter(isPaper),
    );
    return (
      <div data-wide className="space-y-6">
        <h1 className="text-2xl font-semibold">Previous Year Papers</h1>
        {free.length > 0 ? (
          <section aria-labelledby="free-papers" className="space-y-3">
            <div className="space-y-1">
              <h2 id="free-papers" className="text-lg font-semibold">
                Free papers
              </h2>
              <p className="text-muted-foreground max-w-3xl text-sm">
                These papers are free to take. The clock starts when you press
                Start on the paper&apos;s page and keeps running if you close
                it.
              </p>
            </div>
            <PaperGrid papers={free} />
          </section>
        ) : null}
        <div className="max-w-xl space-y-3 rounded-lg border p-4">
          <p className="font-medium">
            {free.length > 0
              ? "Every other paper needs a plan."
              : "Previous year papers need an active subscription."}
          </p>
          <p className="text-muted-foreground text-sm">
            Choose a plan to take the papers of past years and see your results.
          </p>
          <Button asChild className="max-md:h-11">
            <Link href="/subscribe">See the plans</Link>
          </Button>
        </div>
      </div>
    );
  }

  const [tests, running] = await Promise.all([
    fetchAll((from, to) =>
      supabase
        .from("tests")
        .select(
          "id, title, description, test_type, duration_minutes, question_count, difficulty, subjects!inner(name, is_previous_year), chapters(name)",
        )
        // RLS hides unpublished tests from students, not from an admin.
        .eq("is_published", true)
        .is("owner_id", null)
        .eq("test_type", "chapter")
        .eq("subjects.is_previous_year", true)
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
  ]);
  if (running.error) {
    throw new Error(`attempt lookup failed: ${running.error.code}`);
  }
  const papers = newestPaperFirst(tests.filter(isPaper));

  return (
    // data-wide: the tiles use the width of the page (the student layout widens for it).
    <div data-wide className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">Previous Year Papers</h1>
        <p className="text-muted-foreground max-w-3xl text-sm">
          The papers of past years. Each paper has its own questions, in the
          paper&apos;s order, and its own length and time. The clock starts when
          you press Start and keeps running if you close the page.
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

      {papers.length === 0 ? (
        <p className="text-sm">No previous year papers are available yet.</p>
      ) : (
        <PaperGrid papers={papers} />
      )}
    </div>
  );
}
