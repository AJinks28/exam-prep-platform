import type { Metadata } from "next";
import Link from "next/link";
import { CatalogForm } from "@/components/admin/catalog-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { loadStudents } from "@/lib/admin/load-people";
import {
  PAGE_SIZE,
  parseStudentParams,
  studentsExportHref,
  studentsHref,
  subscriptionStateText,
} from "@/lib/admin/people-list";
import { totalPages } from "@/lib/admin/question-list";
import { requireAdmin } from "@/lib/auth/require-user";
import { formatDateIst } from "@/lib/format";
import { INDIAN_STATES_AND_UTS } from "@/lib/india-states";
import { cn } from "@/lib/utils";
import { changeMobile } from "./actions";

export const metadata: Metadata = { title: "Students" };

const stateStyles = {
  active: "bg-green-100 text-green-900 dark:bg-green-950 dark:text-green-200",
  ended: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  none: "bg-muted",
} as const;

// Registered students (AC-ADM-06): name, email, mobile, when they joined and the state of
// their plan, a page at a time, with one search box (name, email or mobile). The state
// comes from the database's own date rule. An admin can change or release a student's
// mobile number here (OQ-18). DEC-75 adds the college, city and home state, the plan's
// name and the referral code used, filters on the home state, the college and the state
// of the plan, and a download of every student that matches (each download is recorded).
export default async function StudentsPage(
  props: PageProps<"/admin/students">,
) {
  await requireAdmin();
  const params = parseStudentParams(await props.searchParams);
  const { total, rows } = await loadStudents(params);

  const hasFilters = Boolean(
    params.q || params.state || params.college || params.plan,
  );
  const pages = totalPages(total);
  const pastTheEnd = rows.length === 0 && total > 0;

  return (
    <div className="max-w-4xl space-y-6">
      <h1 className="text-2xl font-semibold">Students</h1>

      {/* Keyed on the search: the field is uncontrolled, so without a new key it would
          keep a stale value after Clear; autoComplete off stops the browser restoring an
          old value on Back. */}
      <form
        key={studentsHref(params)}
        method="get"
        action="/admin/students"
        autoComplete="off"
        className="space-y-3"
      >
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-0 flex-1 space-y-1">
            <Label htmlFor="q">Search by name, email or mobile number</Label>
            <Input
              id="q"
              name="q"
              defaultValue={params.q ?? ""}
              maxLength={100}
              className="h-11 md:h-8"
            />
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="min-w-0 space-y-1">
            <Label htmlFor="state">State</Label>
            <Select id="state" name="state" defaultValue={params.state ?? ""}>
              <option value="">Any state</option>
              {INDIAN_STATES_AND_UTS.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </Select>
          </div>
          <div className="min-w-0 space-y-1">
            <Label htmlFor="college">College (part of the name)</Label>
            <Input
              id="college"
              name="college"
              defaultValue={params.college ?? ""}
              maxLength={150}
              className="h-11 md:h-8"
            />
          </div>
          <div className="min-w-0 space-y-1">
            <Label htmlFor="plan">Plan</Label>
            <Select id="plan" name="plan" defaultValue={params.plan ?? ""}>
              <option value="">Any plan state</option>
              <option value="active">Active</option>
              <option value="ended">Not active</option>
              <option value="none">No plan</option>
            </Select>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" className="h-11 md:h-8">
            Search
          </Button>
          {hasFilters ? (
            <Button asChild variant="outline" className="h-11 md:h-8">
              <Link href="/admin/students">Clear</Link>
            </Button>
          ) : null}
        </div>
      </form>

      <p className="text-muted-foreground text-sm" role="status">
        {pastTheEnd
          ? "There are no students on this page."
          : `${total.toLocaleString("en-IN")} student${total === 1 ? "" : "s"}${hasFilters ? " match" : ""}`}
      </p>

      {total > 0 ? (
        <div className="space-y-1">
          <Button asChild variant="outline" className="h-11 md:h-8">
            <a href={studentsExportHref(params)} download>
              Download these students (CSV)
            </a>
          </Button>
          <p className="text-muted-foreground text-xs">
            The file holds every student that matches, not only this page, and
            opens in Excel. Each download is recorded.
          </p>
        </div>
      ) : null}

      {rows.length === 0 ? (
        pastTheEnd ? (
          <Link
            href={studentsHref({ ...params, page: 1 })}
            className="text-sm underline"
          >
            Go to the first page
          </Link>
        ) : (
          <p className="text-sm">
            {hasFilters
              ? "No student matches this search."
              : "No students yet."}
          </p>
        )
      ) : (
        <ul className="space-y-3">
          {rows.map((student) => (
            <li key={student.id} className="space-y-2 rounded-lg border p-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-medium break-words">
                  {student.full_name}
                </span>
                <span
                  className={cn(
                    "rounded px-1.5 py-0.5 text-xs",
                    stateStyles[student.state],
                  )}
                >
                  {subscriptionStateText(student.state, student.ends_at)}
                </span>
              </div>
              <p className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 text-sm">
                <span className="break-all">{student.email ?? "No email"}</span>
                <span>{student.mobile ?? "No mobile number"}</span>
                <span>Joined {formatDateIst(student.joined)}</span>
              </p>
              <p className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 text-sm">
                <span className="break-words">
                  {[student.college_name, student.city, student.home_state]
                    .filter(Boolean)
                    .join(", ") || "No college details"}
                </span>
                <span>Plan: {student.plan_name ?? "none"}</span>
                {student.referral_code_used ? (
                  <span className="break-all">
                    Referral code: {student.referral_code_used}
                  </span>
                ) : null}
              </p>
              <details className="text-sm">
                <summary className="cursor-pointer py-2 underline-offset-4 hover:underline max-md:min-h-11">
                  Change or release the mobile number
                </summary>
                <div className="space-y-1 pt-2">
                  <CatalogForm
                    action={changeMobile}
                    inline
                    submitLabel="Save"
                    hidden={{ id: student.id }}
                    fields={[
                      {
                        name: "mobile",
                        label: `Mobile number of ${student.full_name}`,
                        defaultValue: student.mobile ?? "",
                        required: false,
                      },
                    ]}
                  />
                  <p className="text-muted-foreground text-xs">
                    Leave it empty to release the number, so that it can be used
                    for another account.
                  </p>
                </div>
              </details>
            </li>
          ))}
        </ul>
      )}

      {pages > 1 && !pastTheEnd ? (
        <nav aria-label="Pages" className="flex items-center justify-between">
          {params.page > 1 ? (
            <Button asChild variant="outline" className="h-11 md:h-8">
              <Link href={studentsHref({ ...params, page: params.page - 1 })}>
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
              <Link href={studentsHref({ ...params, page: params.page + 1 })}>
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
