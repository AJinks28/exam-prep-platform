import type { Metadata } from "next";
import Link from "next/link";
import { loadCatalogOptions } from "@/lib/admin/catalog-options";
import {
  escapeLike,
  listHref,
  pageRange,
  PAGE_SIZE,
  parseListParams,
  totalPages,
} from "@/lib/admin/question-list";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { requireAdmin } from "@/lib/auth/require-user";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Questions" };

export default async function QuestionsPage(
  props: PageProps<"/admin/questions">,
) {
  await requireAdmin();
  const params = parseListParams(await props.searchParams);

  const supabase = await createClient();
  const { subjects, chapters } = await loadCatalogOptions(supabase, "include");

  const { from, to } = pageRange(params.page);
  let query = supabase
    .from("questions")
    .select("id, stem, difficulty, status, subjects(name), chapters(name)", {
      count: "exact",
    })
    .order("updated_at", { ascending: false })
    .order("id")
    .range(from, to);
  if (params.subject) query = query.eq("subject_id", params.subject);
  if (params.chapter) query = query.eq("chapter_id", params.chapter);
  if (params.difficulty) query = query.eq("difficulty", params.difficulty);
  if (params.status) query = query.eq("status", params.status);
  if (params.q) query = query.ilike("stem", `%${escapeLike(params.q)}%`);

  const { data, count, error } = await query;
  // A page number past the end: PostgREST refuses the range. Show an empty page
  // with a way back instead of an error page.
  const pastTheEnd = error?.code === "PGRST103";
  if (error && !pastTheEnd) {
    throw new Error(`questions lookup failed: ${error.code}`);
  }
  const questions = data ?? [];
  const pages = totalPages(count ?? 0);
  const filtered = Boolean(
    params.subject ||
    params.chapter ||
    params.difficulty ||
    params.status ||
    params.q,
  );

  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Questions</h1>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" className="max-md:h-11">
            <Link href="/admin/questions/import">Import from file</Link>
          </Button>
          <Button asChild className="max-md:h-11">
            <Link href="/admin/questions/new">New question</Link>
          </Button>
        </div>
      </div>

      {/* Keyed on the filters: the fields are uncontrolled, so without a new key
          they would keep stale values after Clear; autoComplete off stops the browser
          restoring old field values on Back. */}
      <form
        key={listHref(params)}
        method="get"
        action="/admin/questions"
        autoComplete="off"
        className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
      >
        <div className="space-y-1 sm:col-span-2 lg:col-span-3">
          <Label htmlFor="q">Search the question text</Label>
          <Input
            id="q"
            name="q"
            defaultValue={params.q ?? ""}
            maxLength={100}
            className="h-11 md:h-8"
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="subject">Subject</Label>
          <Select
            id="subject"
            name="subject"
            defaultValue={params.subject ?? ""}
          >
            <option value="">All subjects</option>
            {subjects.map((subject) => (
              <option key={subject.id} value={subject.id}>
                {subject.name}
              </option>
            ))}
          </Select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="chapter">Chapter</Label>
          <Select
            id="chapter"
            name="chapter"
            defaultValue={params.chapter ?? ""}
          >
            <option value="">All chapters</option>
            {subjects.map((subject) => (
              <optgroup key={subject.id} label={subject.name}>
                {chapters
                  .filter((chapter) => chapter.subjectId === subject.id)
                  .map((chapter) => (
                    <option key={chapter.id} value={chapter.id}>
                      {chapter.name}
                    </option>
                  ))}
              </optgroup>
            ))}
          </Select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="difficulty">Difficulty</Label>
          <Select
            id="difficulty"
            name="difficulty"
            defaultValue={params.difficulty ?? ""}
          >
            <option value="">Any difficulty</option>
            <option value="easy">Easy</option>
            <option value="medium">Medium</option>
            <option value="hard">Hard</option>
          </Select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="status">Status</Label>
          <Select id="status" name="status" defaultValue={params.status ?? ""}>
            <option value="">Draft and published</option>
            <option value="draft">Draft</option>
            <option value="published">Published</option>
          </Select>
        </div>
        <div className="flex items-end gap-2">
          <Button type="submit" variant="outline" className="h-11 md:h-8">
            Apply
          </Button>
          {filtered ? (
            <Button asChild variant="ghost" className="h-11 md:h-8">
              <Link href="/admin/questions">Clear</Link>
            </Button>
          ) : null}
        </div>
      </form>

      <p className="text-muted-foreground text-sm" role="status">
        {pastTheEnd
          ? "There are no questions on this page."
          : `${count ?? 0} question${count === 1 ? "" : "s"}${filtered ? " match" : ""}`}
      </p>

      {questions.length === 0 ? (
        pastTheEnd ? (
          <Link
            href={listHref({ ...params, page: 1 })}
            className="text-sm underline"
          >
            Go to the first page
          </Link>
        ) : (
          <p className="text-sm">
            {filtered
              ? "No question matches these filters."
              : "No questions yet."}
          </p>
        )
      ) : (
        <ul className="space-y-3">
          {questions.map((question) => (
            <li key={question.id} className="space-y-2 rounded-lg border p-3">
              <Link
                href={`/admin/questions/${question.id}`}
                className="line-clamp-2 font-medium underline-offset-4 hover:underline"
              >
                {question.stem}
              </Link>
              <p className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                <span>
                  {question.subjects?.name} / {question.chapters?.name}
                </span>
                <span className="capitalize">
                  {question.difficulty ?? "No difficulty"}
                </span>
                <span
                  className={
                    question.status === "published"
                      ? "rounded bg-green-100 px-1.5 py-0.5 text-xs text-green-900 dark:bg-green-950 dark:text-green-200"
                      : "bg-muted rounded px-1.5 py-0.5 text-xs"
                  }
                >
                  {question.status === "published" ? "Published" : "Draft"}
                </span>
              </p>
            </li>
          ))}
        </ul>
      )}

      {pages > 1 && !pastTheEnd ? (
        <nav aria-label="Pages" className="flex items-center justify-between">
          {params.page > 1 ? (
            <Button asChild variant="outline" className="h-11 md:h-8">
              <Link href={listHref({ ...params, page: params.page - 1 })}>
                Previous
              </Link>
            </Button>
          ) : (
            <span />
          )}
          <span className="text-muted-foreground text-sm">
            Page {params.page} of {pages} ({PAGE_SIZE} per page)
          </span>
          {params.page < pages ? (
            <Button asChild variant="outline" className="h-11 md:h-8">
              <Link href={listHref({ ...params, page: params.page + 1 })}>
                Next
              </Link>
            </Button>
          ) : (
            <span />
          )}
        </nav>
      ) : null}
    </div>
  );
}
