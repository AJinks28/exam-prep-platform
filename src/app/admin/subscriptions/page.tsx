import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { loadSubscriptions } from "@/lib/admin/load-people";
import {
  PAGE_SIZE,
  parseSubscriptionParams,
  subscriptionReason,
  subscriptionsHref,
  type SubscriptionFilter,
} from "@/lib/admin/people-list";
import { totalPages } from "@/lib/admin/question-list";
import { requireAdmin } from "@/lib/auth/require-user";
import { formatDateIst } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Subscriptions" };

const FILTERS: readonly { value: SubscriptionFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "active", label: "Active" },
  { value: "ended", label: "Not active" },
];

// Every subscription (AC-ADM-06), latest end first, with the student, the plan, the dates
// and the payment it came from. "Active" is the database's date rule (status active and
// started and not ended); "Not active" covers ended by date, cancelled and not started
// yet, and the status stored with the row is shown so the reason is visible.
export default async function SubscriptionsPage(
  props: PageProps<"/admin/subscriptions">,
) {
  await requireAdmin();
  const params = parseSubscriptionParams(await props.searchParams);
  const { total, rows } = await loadSubscriptions(params);

  const pages = totalPages(total);
  const pastTheEnd = rows.length === 0 && total > 0;

  return (
    <div className="max-w-4xl space-y-6">
      <h1 className="text-2xl font-semibold">Subscriptions</h1>

      <nav aria-label="Filter" className="flex flex-wrap gap-2">
        {FILTERS.map((filter) => (
          <Button
            key={filter.value}
            asChild
            variant={params.filter === filter.value ? "default" : "outline"}
            className="h-11 md:h-8"
          >
            <Link
              href={subscriptionsHref({ filter: filter.value })}
              aria-current={params.filter === filter.value ? "page" : undefined}
            >
              {filter.label}
            </Link>
          </Button>
        ))}
      </nav>

      <p className="text-muted-foreground text-sm" role="status">
        {pastTheEnd
          ? "There are no subscriptions on this page."
          : `${total.toLocaleString("en-IN")} subscription${total === 1 ? "" : "s"}`}
      </p>

      {rows.length === 0 ? (
        pastTheEnd ? (
          <Link
            href={subscriptionsHref({ filter: params.filter, page: 1 })}
            className="text-sm underline"
          >
            Go to the first page
          </Link>
        ) : (
          <p className="text-sm">
            {params.filter === "all"
              ? "No subscriptions yet."
              : "No subscription is in this state."}
          </p>
        )
      ) : (
        <ul className="space-y-3">
          {rows.map((row) => (
            <li key={row.id} className="space-y-2 rounded-lg border p-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-medium break-words">{row.full_name}</span>
                <span
                  className={cn(
                    "rounded px-1.5 py-0.5 text-xs",
                    row.is_active
                      ? "bg-green-100 text-green-900 dark:bg-green-950 dark:text-green-200"
                      : "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
                  )}
                >
                  {row.is_active
                    ? "Active"
                    : `Not active, ${subscriptionReason(row)}`}
                </span>
              </div>
              <p className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 text-sm">
                <span className="break-all">{row.email ?? "No email"}</span>
                <span>{row.plan_name}</span>
                <span>
                  {formatDateIst(row.starts_at)} to {formatDateIst(row.ends_at)}
                </span>
              </p>
              <p className="text-muted-foreground text-xs break-all">
                {row.payment_id
                  ? `Payment ${row.payment_id}`
                  : `Order ${row.order_id}`}
              </p>
            </li>
          ))}
        </ul>
      )}

      {pages > 1 && !pastTheEnd ? (
        <nav aria-label="Pages" className="flex items-center justify-between">
          {params.page > 1 ? (
            <Button asChild variant="outline" className="h-11 md:h-8">
              <Link
                href={subscriptionsHref({
                  filter: params.filter,
                  page: params.page - 1,
                })}
              >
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
              <Link
                href={subscriptionsHref({
                  filter: params.filter,
                  page: params.page + 1,
                })}
              >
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
