import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { TestForm, type TestFormValues } from "@/components/admin/test-form";
import { loadCatalogOptions } from "@/lib/admin/catalog-options";
import { isPaper } from "@/lib/admin/test-rules";
import { requireAdmin } from "@/lib/auth/require-user";
import { createClient } from "@/lib/supabase/server";
import { idSchema } from "@/lib/validation/catalog";
import { updateTest } from "../actions";

export const metadata: Metadata = { title: "Edit test" };

export default async function EditTestPage(
  props: PageProps<"/admin/tests/[id]">,
) {
  await requireAdmin();
  const parsedId = idSchema.safeParse((await props.params).id);
  if (!parsedId.success) notFound();

  const supabase = await createClient();
  const { data: test, error } = await supabase
    .from("tests")
    .select(
      "id, title, description, test_type, subject_id, chapter_id, duration_minutes, question_count, difficulty, is_published, subjects(is_previous_year)",
    )
    .eq("id", parsedId.data)
    // A student's own test is not the admin's to edit (DEC-82).
    .is("owner_id", null)
    .maybeSingle();
  if (error) throw new Error(`test lookup failed: ${error.code}`);
  if (!test) notFound();

  // A previous year paper keeps its own length and time, which the form would replace
  // with the pattern's, so it is shown and not edited (DEC-81).
  if (isPaper(test)) {
    return (
      <div className="max-w-xl space-y-4">
        <Link
          href="/admin/tests"
          className="text-muted-foreground text-sm underline-offset-4 hover:underline"
        >
          All tests
        </Link>
        <h1 className="text-2xl font-semibold">{test.title}</h1>
        <p className="text-sm">
          This is a previous year paper: {test.question_count} questions in the
          paper&apos;s own order, {test.duration_minutes} minutes. Its
          questions, length and time are set up by the developer and cannot be
          changed here.
        </p>
        <p className="text-muted-foreground text-sm">
          To show or hide it, use Publish or Unpublish in the list of tests. To
          correct the text of one of its questions, open the question from
          Questions.
        </p>
      </div>
    );
  }

  const initial: TestFormValues = {
    title: test.title,
    description: test.description ?? "",
    testType: test.test_type,
    subjectId: test.subject_id ?? "",
    chapterId: test.chapter_id ?? "",
    difficulty: test.difficulty ?? "",
    status: test.is_published ? "published" : "draft",
  };

  const { subjects, chapters } = await loadCatalogOptions(supabase);

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <Link
          href="/admin/tests"
          className="text-muted-foreground text-sm underline-offset-4 hover:underline"
        >
          All tests
        </Link>
        <h1 className="text-2xl font-semibold">Edit test</h1>
        <p className="text-muted-foreground text-sm">
          A change applies to attempts started after it. Attempts already in
          progress keep the questions and time they started with. A test cannot
          be deleted: unpublish it instead.
        </p>
      </div>

      <TestForm
        action={updateTest}
        subjects={subjects}
        chapters={chapters}
        initial={initial}
        submitLabel="Save changes"
        hidden={{ id: test.id }}
      />
    </div>
  );
}
