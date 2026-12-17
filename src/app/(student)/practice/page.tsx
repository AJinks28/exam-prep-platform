import type { Metadata } from "next";
import Link from "next/link";
import { StartPracticeForm } from "@/components/practice/start-practice-form";
import { Button } from "@/components/ui/button";
import { requireUser } from "@/lib/auth/require-user";
import { formatDateIst } from "@/lib/format";
import { accuracyPercent } from "@/lib/practice/rules";
import { fetchAll } from "@/lib/supabase/fetch-all";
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
    // Without a plan a student practises the chapters marked free (DEC-87), one chapter
    // at a time, or the whole of a subject whose chapters are all free (migration 34).
    // The database refuses anything wider.
    const freeChapters = await fetchAll((from, to) =>
      supabase
        .from("chapters")
        .select(
          "id, subject_id, name, subjects!inner(id, name, is_previous_year)",
        )
        .eq("is_free", true)
        .eq("subjects.is_previous_year", false)
        .order("display_order")
        .order("name")
        .order("id")
        .range(from, to),
    );
    const freeSubjects = [
      ...new Map(
        freeChapters.map((chapter) => [
          chapter.subjects.id,
          { id: chapter.subjects.id, name: chapter.subjects.name },
        ]),
      ).values(),
    ].sort((a, b) => a.name.localeCompare(b.name));
    // A free subject is one with no paid chapter. Students read active chapters only,
    // which is what the database counts too.
    const paidChapters =
      freeSubjects.length > 0
        ? await supabase
            .from("chapters")
            .select("subject_id")
            .in(
              "subject_id",
              freeSubjects.map((subject) => subject.id),
            )
            .eq("is_free", false)
        : { data: [], error: null };
    if (paidChapters.error) {
      throw new Error(`chapter lookup failed: ${paidChapters.error.code}`);
    }
    const partlyPaid = new Set(
      (paidChapters.data ?? []).map((chapter) => chapter.subject_id),
    );
    const wholeSubjectIds = freeSubjects
      .map((subject) => subject.id)
      .filter((id) => !partlyPaid.has(id));

    return (
      <div className="max-w-xl space-y-6">
        <h1 className="text-2xl font-semibold">Practice</h1>
        {freeChapters.length > 0 ? (
          <section aria-labelledby="free-practice" className="space-y-4">
            <div className="space-y-1">
              <h2 id="free-practice" className="text-lg font-semibold">
                Free practice
              </h2>
              <p className="text-muted-foreground text-sm">
                These chapters are free. Choose one to practise all of its
                questions, with the explanation for each.
                {wholeSubjectIds.length > 0
                  ? " Where a whole subject is free, you can also practise all of its chapters together."
                  : ""}
              </p>
            </div>
            <StartPracticeForm
              requireChapter
              wholeSubjectIds={wholeSubjectIds}
              subjects={freeSubjects}
              chapters={freeChapters.map((chapter) => ({
                id: chapter.id,
                subjectId: chapter.subject_id,
                name: chapter.name,
              }))}
            />
          </section>
        ) : null}
        <div className="space-y-3 rounded-lg border p-4">
          <p className="font-medium">
            {freeChapters.length > 0
              ? "Every other chapter needs a plan."
              : "Practice needs an active subscription."}
          </p>
          <p className="text-muted-foreground text-sm">
            Choose a plan to practice questions by subject and chapter and see
            the explanation for each one.
          </p>
          <Button asChild className="max-md:h-11">
            <Link href="/subscribe">See the plans</Link>
          </Button>
        </div>
      </div>
    );
  }

  // Active subjects and chapters only: the policies hide the rest from students.
  const [subjects, chapters, sessions] = await Promise.all([
    fetchAll((from, to) =>
      supabase
        .from("subjects")
        .select("id, name")
        // Previous year questions are not practised: they belong to their papers
        // and to mock tests (DEC-81). The start function refuses them as well.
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
    supabase
      .from("attempts")
      .select(
        "id, status, started_at, total_questions, correct_count, incorrect_count",
      )
      .eq("mode", "practice")
      .order("started_at", { ascending: false })
      .limit(5),
  ]);
  if (sessions.error) {
    throw new Error(`practice lookup failed: ${sessions.error.code}`);
  }

  return (
    <div className="space-y-10">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">Practice</h1>
        <p className="text-muted-foreground text-sm">
          Pick what to practice. After each answer you see the right option and
          the explanation.
        </p>
      </div>

      <StartPracticeForm
        subjects={subjects}
        chapters={chapters
          // Not the chapters of the previous-year subject, which is not listed.
          .filter((chapter) =>
            subjects.some((subject) => subject.id === chapter.subject_id),
          )
          .map((chapter) => ({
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
                  {formatDateIst(session.started_at)}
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
