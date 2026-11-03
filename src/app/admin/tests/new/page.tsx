import type { Metadata } from "next";
import Link from "next/link";
import { TestForm, type TestFormValues } from "@/components/admin/test-form";
import { loadCatalogOptions } from "@/lib/admin/catalog-options";
import { requireAdmin } from "@/lib/auth/require-user";
import { createClient } from "@/lib/supabase/server";
import { createTest } from "../actions";

export const metadata: Metadata = { title: "New test" };

const blank: TestFormValues = {
  title: "",
  description: "",
  testType: "",
  subjectId: "",
  chapterId: "",
  durationMinutes: "",
  questionCount: "",
  difficulty: "",
  status: "draft",
};

export default async function NewTestPage() {
  await requireAdmin();
  const { subjects, chapters } = await loadCatalogOptions(await createClient());

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <Link
          href="/admin/tests"
          className="text-muted-foreground text-sm underline-offset-4 hover:underline"
        >
          All tests
        </Link>
        <h1 className="text-2xl font-semibold">New test</h1>
      </div>

      <TestForm
        action={createTest}
        subjects={subjects}
        chapters={chapters}
        initial={blank}
        submitLabel="Create test"
      />
    </div>
  );
}
