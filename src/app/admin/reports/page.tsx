import type { Metadata } from "next";
import Link from "next/link";
import { RowAction } from "@/components/admin/row-action";
import { Button } from "@/components/ui/button";
import { reportsHref, parseReportListParams } from "@/lib/admin/report-list";
import { PAGE_SIZE, pageRange, totalPages } from "@/lib/admin/question-list";
import { requireAdmin } from "@/lib/auth/require-user";
import { formatDateIst } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { setReportStatus } from "./actions";

export const metadata: Metadata = { title: "Reports" };

const STATUSES = [
  { value: "open", label: "Open" },
  { value: "resolved", label: "Resolved" },
  { value: "dismissed", label: "Dismissed" },
] as const;

const statusStyles = {
  open: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  resolved: "bg-green-100 text-green-900 dark:bg-green-950 dark:text-green-200",
  dismissed: "bg-muted",
} as const;

export default async function ReportsPage(props: PageProps<"/admin/reports">) {
  await requireAdmin();
  const params = parseReportListParams(await props.searchParams);
  const supabase = await createClient();

  // The oldest open report first (it has waited longest); the handled ones by when
  // they were handled, latest first. Two foreign keys point at profiles, so each
  // embed names its own.
  const { from, to } = pageRange(params.page);
  const list = supabase
    .from("question_reports")
    .select(
      "id, reason, status, created_at, resolved_at, question_id, questions(stem, subjects(name), chapters(name)), reporter:profiles!question_reports_user_id_fkey(full_name), resolver:profiles!question_reports_resolved_by_fkey(full_name)",
      { count: "exact" },
    )
    .eq("status", params.status)
    .order(params.status === "open" ? "created_at" : "resolved_at", {
      ascending: params.status === "open",
    })
    .order("id")
    .range(from, to);

  const counts = Promise.all(
    STATUSES.map(({ value }) =>
      supabase
        .from("question_reports")
        .select("id", { count: "exact", head: true })
        .eq("status", value),
    ),
  );

  const [{ data, count, error }, countResults] = await Promise.all([
    list,
    counts,
  ]);
  // A page number past the end: PostgREST refuses the range. Show an empty page with
  // a way back instead of an error page.
  const pastTheEnd = error?.code === "PGRST103";
  if (error && !pastTheEnd) {
    throw new Error(`reports lookup failed: ${error.code}`);
  }
  for (const result of countResults) {
    if (result.error) {
      throw new Error(`reports count failed: ${result.error.code}`);
    }
  }
  const reports = data ?? [];
  const pages = totalPages(count ?? 0);

  return (
    <div className="max-w-4xl space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">Reports</h1>
        <p className="text-muted-foreground text-sm">
          Questions students have reported. Resolve a report once the question
          is fixed, or dismiss it. Correcting an answer key does not re-mark
          sessions and tests that are already finished: students see a note
          instead.
        </p>
      </div>

      <nav aria-label="Report status" className="flex flex-wrap gap-2">
        {STATUSES.map(({ value, label }, index) => (
          <Link
            key={value}
            href={reportsHref({ status: value })}
            aria-current={params.status === value ? "page" : undefined}
            className={cn(
              "inline-flex h-11 items-center rounded-md border px-3 text-sm md:h-8",
              params.status === value
                ? "bg-muted font-medium"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {label} ({countResults[index].count ?? 0})
          </Link>
        ))}
      </nav>

      {reports.length === 0 ? (
        pastTheEnd ? (
          <Link
            href={reportsHref({ status: params.status })}
            className="text-sm underline"
          >
            Go to the first page
          </Link>
        ) : (
          <p className="text-sm">
            {params.status === "open"
              ? "No open reports."
              : `No ${params.status} reports.`}
          </p>
        )
      ) : (
        <ul className="space-y-3">
          {reports.map((report) => (
            <li key={report.id} className="space-y-3 rounded-lg border p-4">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span
                  className={cn(
                    "rounded px-1.5 py-0.5 font-medium capitalize",
                    statusStyles[report.status],
                  )}
                >
                  {report.status}
                </span>
                <span className="text-muted-foreground">
                  {report.reporter?.full_name || "A student"},{" "}
                  {formatDateIst(report.created_at)}
                </span>
              </div>
              {/* A reason can be one long unbroken word (up to 1000 characters). */}
              <p className="break-words whitespace-pre-line">{report.reason}</p>
              <div className="bg-muted/50 space-y-1 rounded-md p-3 text-sm">
                <p className="line-clamp-3 break-words whitespace-pre-line">
                  {report.questions?.stem ?? "This question no longer exists."}
                </p>
                {report.questions ? (
                  <p className="text-muted-foreground text-xs">
                    {report.questions.subjects?.name} /{" "}
                    {report.questions.chapters?.name}
                  </p>
                ) : null}
              </div>
              <div className="flex flex-wrap items-start gap-2">
                <Button
                  asChild
                  variant="outline"
                  className="max-md:h-11 md:h-8"
                >
                  <Link href={`/admin/questions/${report.question_id}`}>
                    Edit question
                  </Link>
                </Button>
                {report.status === "open" ? (
                  <>
                    <RowAction
                      action={setReportStatus}
                      fields={{ id: report.id, decision: "resolved" }}
                      label="Resolve"
                      ariaLabel={`Resolve the report on ${report.questions?.stem.slice(0, 40) ?? "this question"}`}
                    />
                    <RowAction
                      action={setReportStatus}
                      fields={{ id: report.id, decision: "dismissed" }}
                      label="Dismiss"
                      variant="ghost"
                      ariaLabel={`Dismiss the report on ${report.questions?.stem.slice(0, 40) ?? "this question"}`}
                    />
                  </>
                ) : (
                  <p className="text-muted-foreground self-center text-xs">
                    {report.status === "resolved" ? "Resolved" : "Dismissed"}
                    {report.resolver?.full_name
                      ? ` by ${report.resolver.full_name}`
                      : ""}
                    {report.resolved_at
                      ? ` on ${formatDateIst(report.resolved_at)}`
                      : ""}
                  </p>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {pages > 1 && !pastTheEnd ? (
        <nav aria-label="Pages" className="flex items-center justify-between">
          {params.page > 1 ? (
            <Button asChild variant="outline" className="h-11 md:h-8">
              <Link href={reportsHref({ ...params, page: params.page - 1 })}>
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
              <Link href={reportsHref({ ...params, page: params.page + 1 })}>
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
