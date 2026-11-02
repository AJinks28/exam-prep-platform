import type { Metadata } from "next";
import Link from "next/link";
import { CatalogForm } from "@/components/admin/catalog-form";
import { RowAction } from "@/components/admin/row-action";
import { Button } from "@/components/ui/button";
import { requireAdmin } from "@/lib/auth/require-user";
import { createClient } from "@/lib/supabase/server";
import { createSubject, moveSubject, setSubjectActive } from "./actions";

export const metadata: Metadata = { title: "Subjects" };

function plural(count: number, word: string) {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

export default async function SubjectsPage() {
  await requireAdmin();

  const supabase = await createClient();
  const { data: subjects, error } = await supabase
    .from("subjects")
    .select(
      "id, name, slug, description, display_order, is_active, chapters(count), questions(count)",
    )
    .order("display_order")
    .order("created_at")
    .order("id");
  if (error) throw new Error(`subjects lookup failed: ${error.code}`);

  return (
    <div className="max-w-3xl space-y-8">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">Subjects</h1>
        <p className="text-muted-foreground text-sm">
          The order here is the order students see. Deactivating a subject hides
          it and all its questions from students.
        </p>
      </div>

      {subjects.length === 0 ? (
        <p className="text-muted-foreground text-sm">No subjects yet.</p>
      ) : (
        <ul className="space-y-3">
          {subjects.map((subject, index) => (
            <li key={subject.id} className="space-y-3 rounded-lg border p-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={`/admin/subjects/${subject.id}`}
                    className="font-medium underline-offset-4 hover:underline"
                  >
                    {subject.name}
                  </Link>
                  {subject.is_active ? null : (
                    <span className="bg-muted text-muted-foreground rounded px-1.5 py-0.5 text-xs">
                      Inactive
                    </span>
                  )}
                </div>
                <p className="text-muted-foreground text-sm">
                  {plural(subject.chapters[0]?.count ?? 0, "chapter")},{" "}
                  {plural(subject.questions[0]?.count ?? 0, "question")}
                </p>
                {subject.description ? (
                  <p className="text-sm">{subject.description}</p>
                ) : null}
              </div>
              <div className="flex flex-wrap items-start gap-2">
                <RowAction
                  action={moveSubject}
                  fields={{ id: subject.id, direction: "up" }}
                  label="Up"
                  ariaLabel={`Move ${subject.name} up`}
                  disabled={index === 0}
                />
                <RowAction
                  action={moveSubject}
                  fields={{ id: subject.id, direction: "down" }}
                  label="Down"
                  ariaLabel={`Move ${subject.name} down`}
                  disabled={index === subjects.length - 1}
                />
                <Button
                  asChild
                  variant="outline"
                  className="h-11 md:h-8"
                  aria-label={`Edit ${subject.name}`}
                >
                  <Link href={`/admin/subjects/${subject.id}`}>Edit</Link>
                </Button>
                <RowAction
                  action={setSubjectActive}
                  fields={{
                    id: subject.id,
                    active: subject.is_active ? "false" : "true",
                  }}
                  label={subject.is_active ? "Deactivate" : "Activate"}
                  ariaLabel={`${subject.is_active ? "Deactivate" : "Activate"} ${subject.name}`}
                />
              </div>
            </li>
          ))}
        </ul>
      )}

      <section aria-labelledby="add-subject" className="space-y-3">
        <h2 id="add-subject" className="text-lg font-semibold">
          Add a subject
        </h2>
        <CatalogForm
          action={createSubject}
          submitLabel="Add subject"
          fields={[
            { name: "name", label: "Name" },
            {
              name: "description",
              label: "Description",
              required: false,
              hint: "Shown on the homepage. Up to 300 characters.",
            },
          ]}
        />
      </section>
    </div>
  );
}
