import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import {
  QuestionForm,
  type QuestionFormValues,
} from "@/components/admin/question-form";
import { RowAction } from "@/components/admin/row-action";
import { loadCatalogOptions } from "@/lib/admin/catalog-options";
import { requireAdmin } from "@/lib/auth/require-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { idSchema } from "@/lib/validation/catalog";
import { optionKeys } from "@/lib/validation/questions";
import { deleteQuestion, updateQuestion } from "../actions";

export const metadata: Metadata = { title: "Edit question" };

const storedOptions = z.array(
  z.object({ key: z.enum(optionKeys), text: z.string() }),
);

export default async function EditQuestionPage(
  props: PageProps<"/admin/questions/[id]">,
) {
  await requireAdmin();
  const parsedId = idSchema.safeParse((await props.params).id);
  if (!parsedId.success) notFound();
  const id = parsedId.data;

  const supabase = await createClient();
  const { data: question, error } = await supabase
    .from("questions")
    .select(
      "id, subject_id, chapter_id, stem, options, difficulty, status, subjects(is_previous_year)",
    )
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(`question lookup failed: ${error.code}`);
  if (!question) notFound();

  // The answer key has no user-level access: the admin client reads it, and only
  // here, after requireAdmin() above.
  const { data: solution, error: solutionError } = await createAdminClient()
    .from("question_solutions")
    .select("correct_option, explanation")
    .eq("question_id", id)
    .maybeSingle();
  if (solutionError) {
    throw new Error(`solution lookup failed: ${solutionError.code}`);
  }
  if (!solution) throw new Error("question has no answer key");

  const options = storedOptions.safeParse(question.options);
  if (!options.success) throw new Error("question options are malformed");
  const optionText = (key: string) =>
    options.data.find((option) => option.key === key)?.text ?? "";

  const initial: QuestionFormValues = {
    subjectId: question.subject_id,
    chapterId: question.chapter_id,
    stem: question.stem,
    optionA: optionText("A"),
    optionB: optionText("B"),
    optionC: optionText("C"),
    optionD: optionText("D"),
    optionE: optionText("E"),
    correct: solution.correct_option,
    explanation: solution.explanation,
    difficulty: question.difficulty ?? "",
    status: question.status,
  };

  // A question of a previous year paper stays in the papers, and no other question
  // can move into one (DEC-81), so each kind is offered only its own subjects.
  const paper = question.subjects?.is_previous_year === true;
  const { subjects, chapters } = await loadCatalogOptions(
    supabase,
    paper ? "only" : "exclude",
  );

  return (
    <div className="space-y-10">
      <div className="space-y-1">
        <Link
          href="/admin/questions"
          className="text-muted-foreground text-sm underline-offset-4 hover:underline"
        >
          All questions
        </Link>
        <h1 className="text-2xl font-semibold">Edit question</h1>
      </div>

      <QuestionForm
        action={updateQuestion}
        subjects={subjects}
        chapters={chapters}
        initial={initial}
        submitLabel="Save changes"
        hidden={{ id: question.id }}
        paper={paper}
      />

      <section aria-labelledby="danger" className="max-w-2xl space-y-3">
        <h2 id="danger" className="text-lg font-semibold">
          Delete question
        </h2>
        <p className="text-muted-foreground text-sm">
          Not possible once students have practiced it. Set it to draft instead,
          which hides it from students.
        </p>
        <RowAction
          action={deleteQuestion}
          fields={{ id: question.id }}
          label="Delete question"
          variant="destructive"
          confirm="Delete this question and its answer?"
        />
      </section>
    </div>
  );
}
