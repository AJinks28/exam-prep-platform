import type { Metadata } from "next";
import Link from "next/link";
import {
  QuestionForm,
  type QuestionFormValues,
} from "@/components/admin/question-form";
import { loadCatalogOptions } from "@/lib/admin/catalog-options";
import { requireAdmin } from "@/lib/auth/require-user";
import { createClient } from "@/lib/supabase/server";
import { createQuestion } from "../actions";

export const metadata: Metadata = { title: "New question" };

const blank: QuestionFormValues = {
  subjectId: "",
  chapterId: "",
  stem: "",
  optionA: "",
  optionB: "",
  optionC: "",
  optionD: "",
  optionE: "",
  correct: "",
  explanation: "",
  difficulty: "medium",
  status: "draft",
};

export default async function NewQuestionPage() {
  await requireAdmin();
  const { subjects, chapters } = await loadCatalogOptions(await createClient());

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <Link
          href="/admin/questions"
          className="text-muted-foreground text-sm underline-offset-4 hover:underline"
        >
          All questions
        </Link>
        <h1 className="text-2xl font-semibold">New question</h1>
      </div>

      {chapters.length === 0 ? (
        <p className="text-sm">
          A question needs a subject and a chapter.{" "}
          <Link href="/admin/subjects" className="underline">
            Add them first
          </Link>
          .
        </p>
      ) : (
        <QuestionForm
          action={createQuestion}
          subjects={subjects}
          chapters={chapters}
          initial={blank}
          submitLabel="Create question"
        />
      )}
    </div>
  );
}
