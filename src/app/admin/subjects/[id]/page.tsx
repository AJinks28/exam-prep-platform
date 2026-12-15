import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CatalogForm } from "@/components/admin/catalog-form";
import { RowAction } from "@/components/admin/row-action";
import { requireAdmin } from "@/lib/auth/require-user";
import { createClient } from "@/lib/supabase/server";
import { idSchema } from "@/lib/validation/catalog";
import {
  createChapter,
  deleteChapter,
  deleteSubject,
  moveChapter,
  setChapterActive,
  setChapterFree,
  setSubjectActive,
  updateChapter,
  updateSubject,
} from "../actions";

export const metadata: Metadata = { title: "Subject" };

export default async function SubjectPage(
  props: PageProps<"/admin/subjects/[id]">,
) {
  await requireAdmin();
  const parsedId = idSchema.safeParse((await props.params).id);
  if (!parsedId.success) notFound();
  const subjectId = parsedId.data;

  const supabase = await createClient();
  const { data: subject, error } = await supabase
    .from("subjects")
    .select("id, name, slug, description, is_active")
    .eq("id", subjectId)
    .maybeSingle();
  if (error) throw new Error(`subject lookup failed: ${error.code}`);
  if (!subject) notFound();

  const { data: chapters, error: chaptersError } = await supabase
    .from("chapters")
    .select("id, name, is_active, is_free, questions(count)")
    .eq("subject_id", subjectId)
    .order("display_order")
    .order("created_at")
    .order("id");
  if (chaptersError) {
    throw new Error(`chapters lookup failed: ${chaptersError.code}`);
  }

  return (
    <div className="max-w-3xl space-y-10">
      <div className="space-y-1">
        <Link
          href="/admin/subjects"
          className="text-muted-foreground text-sm underline-offset-4 hover:underline"
        >
          All subjects
        </Link>
        <h1 className="text-2xl font-semibold">{subject.name}</h1>
        <p className="text-muted-foreground text-sm">
          URL name: {subject.slug} (fixed when the subject was created).{" "}
          {subject.is_active
            ? "Visible to students."
            : "Inactive: hidden from students."}
        </p>
      </div>

      <section aria-labelledby="details" className="space-y-3">
        <h2 id="details" className="text-lg font-semibold">
          Details
        </h2>
        <CatalogForm
          action={updateSubject}
          submitLabel="Save changes"
          hidden={{ id: subject.id }}
          fields={[
            { name: "name", label: "Name", defaultValue: subject.name },
            {
              name: "description",
              label: "Description",
              required: false,
              defaultValue: subject.description ?? "",
              hint: "Shown on the homepage. Up to 300 characters.",
            },
          ]}
        />
        <div className="flex flex-wrap gap-2">
          <RowAction
            action={setSubjectActive}
            fields={{
              id: subject.id,
              active: subject.is_active ? "false" : "true",
            }}
            label={
              subject.is_active ? "Deactivate subject" : "Activate subject"
            }
          />
        </div>
      </section>

      <section aria-labelledby="chapters" className="space-y-3">
        <h2 id="chapters" className="text-lg font-semibold">
          Chapters
        </h2>
        {chapters.length === 0 ? (
          <p className="text-muted-foreground text-sm">No chapters yet.</p>
        ) : (
          <ul className="space-y-3">
            {chapters.map((chapter, index) => {
              const questionCount = chapter.questions[0]?.count ?? 0;
              return (
                <li
                  key={chapter.id}
                  className="space-y-3 rounded-lg border p-3"
                >
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="text-muted-foreground">
                      {questionCount} question{questionCount === 1 ? "" : "s"}
                    </span>
                    {chapter.is_active ? null : (
                      <span className="bg-muted text-muted-foreground rounded px-1.5 py-0.5 text-xs">
                        Inactive
                      </span>
                    )}
                    {chapter.is_free ? (
                      <span className="bg-brand-amber text-foreground rounded px-1.5 py-0.5 text-xs font-medium">
                        Free
                      </span>
                    ) : null}
                  </div>
                  <CatalogForm
                    inline
                    action={updateChapter}
                    submitLabel="Rename"
                    hidden={{ id: chapter.id }}
                    fields={[
                      {
                        name: "name",
                        label: `Name of chapter ${chapter.name}`,
                        defaultValue: chapter.name,
                      },
                    ]}
                  />
                  <div className="flex flex-wrap items-start gap-2">
                    <RowAction
                      action={moveChapter}
                      fields={{
                        id: chapter.id,
                        subjectId: subject.id,
                        direction: "up",
                      }}
                      label="Up"
                      ariaLabel={`Move ${chapter.name} up`}
                      disabled={index === 0}
                    />
                    <RowAction
                      action={moveChapter}
                      fields={{
                        id: chapter.id,
                        subjectId: subject.id,
                        direction: "down",
                      }}
                      label="Down"
                      ariaLabel={`Move ${chapter.name} down`}
                      disabled={index === chapters.length - 1}
                    />
                    <RowAction
                      action={setChapterFree}
                      fields={{
                        id: chapter.id,
                        free: chapter.is_free ? "false" : "true",
                      }}
                      label={chapter.is_free ? "Make paid" : "Make free"}
                      ariaLabel={`${chapter.is_free ? "Make paid" : "Make free"} ${chapter.name}`}
                    />
                    <RowAction
                      action={setChapterActive}
                      fields={{
                        id: chapter.id,
                        active: chapter.is_active ? "false" : "true",
                      }}
                      label={chapter.is_active ? "Deactivate" : "Activate"}
                      ariaLabel={`${chapter.is_active ? "Deactivate" : "Activate"} ${chapter.name}`}
                    />
                    <RowAction
                      action={deleteChapter}
                      fields={{ id: chapter.id }}
                      label="Delete"
                      ariaLabel={`Delete ${chapter.name}`}
                      variant="destructive"
                      confirm={`Delete the chapter "${chapter.name}"?`}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        <h3 className="pt-2 font-medium">Add a chapter</h3>
        <CatalogForm
          action={createChapter}
          submitLabel="Add chapter"
          hidden={{ subjectId: subject.id }}
          fields={[{ name: "name", label: "Chapter name" }]}
        />
      </section>

      <section aria-labelledby="danger" className="space-y-3">
        <h2 id="danger" className="text-lg font-semibold">
          Delete subject
        </h2>
        <p className="text-muted-foreground text-sm">
          Only possible when the subject has no chapters, questions or tests.
          Otherwise deactivate it.
        </p>
        <RowAction
          action={deleteSubject}
          fields={{ id: subject.id }}
          label="Delete subject"
          variant="destructive"
          confirm={`Delete the subject "${subject.name}"?`}
        />
      </section>
    </div>
  );
}
