import type { Metadata } from "next";
import Link from "next/link";
import { StartPracticeForm } from "@/components/practice/start-practice-form";
import { Button } from "@/components/ui/button";
import { requireUser } from "@/lib/auth/require-user";
import { accuracyPercent } from "@/lib/practice/rules";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Practice" };

export default async function PracticePage() {
  await requireUser();
  const supabase = await createClient();

  // Section 11.1: practice needs an active subscription. The database enforces it
  // as well (the questions policy, and the practice functions).
  const { data: subscribed, error: subscribedError } = await supabase.rpc(
    "current_user_has_active_subscription",
  );
  if (subscribedError) {
    throw new Error(`subscription lookup failed: ${subscribedError.code}`);
  }

  if (!subscribed) {
    return (
      <div className="max-w-xl space-y-4">
        <h1 className="text-2xl font-semibold">Practice</h1>
        <div className="space-y-3 rounded-lg border p-4">
          <p className="font-medium">Practice needs an active subscription.</p>
          <p className="text-muted-foreground text-sm">
            Choose a plan to practise questions by subject and chapter and see
            the explanation for each one.
          </p>
          <Button asChild className="max-md:h-11">
            <Link href="/#pricing">See the plans</Link>
          </Button>
        </div>
      </div>
    );
  }

  // Active subjects and chapters only: the policies hide the rest from students.
  const [subjects, chapters, sessions] = await Promise.all([
    supabase
      .from("subjects")
      .select("id, name")
      .order("display_order")
      .order("name"),
    supabase
      .from("chapters")
      .select("id, subject_id, name")
      .order("display_order")
      .order("name"),
    supabase
      .from("attempts")
      .select(
        "id, status, started_at, total_questions, correct_count, incorrect_count",
      )
      .eq("mode", "practice")
      .order("started_at", { ascending: false })
      .limit(5),
  ]);
  for (const result of [subjects, chapters, sessions]) {
    if (result.error) {
      throw new Error(`practice lookup failed: ${result.error.code}`);
    }
  }

  return (
    <div className="space-y-10">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">Practice</h1>
        <p className="text-muted-foreground text-sm">
          Pick what to practise. After each answer you see the right option and
          the explanation.
        </p>
      </div>

      <StartPracticeForm
        subjects={subjects.data ?? []}
        chapters={(chapters.data ?? []).map((chapter) => ({
          id: chapter.id,
          subjectId: chapter.subject_id,
          name: chapter.name,
        }))}
      />

      {sessions.data && sessions.data.length > 0 ? (
        <section aria-labelledby="recent" className="max-w-xl space-y-3">
          <h2 id="recent" className="text-lg font-semibold">
            Your recent sessions
          </h2>
          <ul className="divide-y rounded-lg border text-sm">
            {sessions.data.map((session) => (
              <li
                key={session.id}
                className="flex flex-wrap items-center justify-between gap-2 p-3"
              >
                <span>
                  {new Date(session.started_at).toLocaleDateString("en-IN", {
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                  })}
                  {": "}
                  {session.total_questions} question
                  {session.total_questions === 1 ? "" : "s"}
                  {session.status === "submitted"
                    ? `, ${accuracyPercent(session.correct_count, session.incorrect_count)}% accuracy`
                    : ", not finished"}
                </span>
                <Link
                  href={`/practice/${session.id}`}
                  className="py-2 underline"
                >
                  {session.status === "submitted" ? "Summary" : "Continue"}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
