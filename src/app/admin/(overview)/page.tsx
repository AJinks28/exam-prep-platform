import type { Metadata } from "next";
import Link from "next/link";
import {
  attemptsText,
  averageMarksText,
  formatSeconds,
  testsCapNote,
} from "@/lib/admin/dashboard";
import { loadAdminDashboard } from "@/lib/admin/load-dashboard";
import { adminNavItems } from "@/lib/admin/nav";
import { requireAdmin } from "@/lib/auth/require-user";
import { formatRupees } from "@/lib/format";
import { accuracyPercent } from "@/lib/practice/rules";

export const metadata: Metadata = { title: "Admin" };

// The menu's own list, without the overview itself, so the two cannot drift apart.
const TOOLS = adminNavItems.filter((item) => item.href !== "/admin");

// The overview (W4-06, AC-ADM-07, AC-PAY-08): the figures of the whole platform, each
// defined in DEC-65 and computed by one SQL function, and how each test is doing. Nothing
// is cached: the numbers are the database's now.
export default async function AdminPage() {
  await requireAdmin();
  const stats = await loadAdminDashboard();

  const answered = stats.correct + stats.incorrect;
  const figures = [
    {
      label: "Registered users",
      value: stats.registered_students.toLocaleString("en-IN"),
      note: "students; admins are not counted",
    },
    {
      label: "Paid users",
      value: stats.paid_students.toLocaleString("en-IN"),
      note: "students with at least one paid payment",
    },
    {
      label: "Active subscriptions",
      value: stats.active_students.toLocaleString("en-IN"),
      note: "students with a plan running now",
    },
    {
      label: "Revenue",
      value: formatRupees(stats.revenue_paise),
      note: "paid payments only",
    },
    {
      label: "Questions attempted",
      value: stats.questions_attempted.toLocaleString("en-IN"),
      note: "answered, in finished sessions and tests",
    },
    {
      label: "Average accuracy",
      value: `${accuracyPercent(stats.correct, stats.incorrect)}%`,
      note: `${answered.toLocaleString("en-IN")} answers, right or wrong`,
    },
  ];

  return (
    <div className="max-w-4xl space-y-8">
      <h1 className="text-2xl font-semibold">Admin console</h1>

      <section aria-labelledby="figures" className="space-y-3">
        <h2 id="figures" className="text-lg font-semibold">
          The platform
        </h2>
        <dl className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          {figures.map((figure) => (
            <div key={figure.label} className="rounded-lg border p-3">
              <dt className="text-muted-foreground text-xs">{figure.label}</dt>
              <dd>
                <span className="block text-2xl font-semibold break-words">
                  {figure.value}
                </span>
                {figure.note ? (
                  <span className="text-muted-foreground block text-xs">
                    {figure.note}
                  </span>
                ) : null}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <section aria-labelledby="tests" className="space-y-3">
        <h2 id="tests" className="text-lg font-semibold">
          Tests
        </h2>
        {stats.tests.length === 0 ? (
          <p className="text-sm">
            No tests yet.{" "}
            <Link href="/admin/tests" className="underline">
              Create one
            </Link>
          </p>
        ) : (
          <ul className="space-y-3">
            {stats.tests.map((test) => (
              <li key={test.id} className="space-y-1 rounded-lg border p-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-medium break-words">{test.title}</span>
                  {test.is_published ? null : (
                    <span className="bg-muted rounded px-1.5 py-0.5 text-xs">
                      Not published
                    </span>
                  )}
                </div>
                <p className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 text-sm">
                  <span>{attemptsText(test.attempts, test.timed_out)}</span>
                  {test.attempts > 0 ? (
                    <>
                      <span>
                        Average marks{" "}
                        {averageMarksText(
                          test.avg_correct,
                          test.avg_incorrect,
                          test.avg_questions,
                        )}
                      </span>
                      <span>
                        Average time {formatSeconds(test.avg_seconds)}
                      </span>
                    </>
                  ) : null}
                </p>
              </li>
            ))}
          </ul>
        )}
        <p className="text-muted-foreground text-xs">
          Attempts are finished ones (handed in or timed out). The average score
          is each attempt&apos;s correct answers as a share of the test&apos;s
          questions; the average time counts the attempts that were handed in. A
          test left open past its time counts as timed out once its student next
          opens the site, so the newest few may be missing.
        </p>
        {testsCapNote(stats.tests.length) ? (
          <p className="text-muted-foreground text-xs">
            {testsCapNote(stats.tests.length)}
          </p>
        ) : null}
      </section>

      <section aria-labelledby="tools" className="space-y-2">
        <h2 id="tools" className="text-lg font-semibold">
          Tools
        </h2>
        <ul className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
          {TOOLS.map((tool) => (
            <li key={tool.href}>
              <Link
                href={tool.href}
                className="inline-block py-2 underline max-md:min-h-11"
              >
                {tool.label}
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
