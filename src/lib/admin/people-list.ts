import { z } from "zod";
import { PAGE_SIZE } from "@/lib/admin/question-list";
import { formatDateIst } from "@/lib/format";
import { mobileSchema } from "@/lib/validation/auth";

// Pure rules for the admin lists of students and subscriptions (W4-05, AC-ADM-06). The
// address bar is user input: anything invalid is dropped, so a stale or edited link
// still shows a list.

export { PAGE_SIZE };
const MAX_SEARCH_LENGTH = 100;

type RawParams = Record<string, string | string[] | undefined>;

const first = (raw: RawParams, key: string) => {
  const value = raw[key];
  return Array.isArray(value) ? value[0] : value;
};

// Plain digits only: "1e3", "0x10" and "1.5" are not page numbers.
function parsePage(value: string | undefined): number {
  return value !== undefined && /^[1-9]\d{0,8}$/.test(value)
    ? Number(value)
    : 1;
}

export function parseStudentParams(raw: RawParams) {
  const q = first(raw, "q")?.trim().slice(0, MAX_SEARCH_LENGTH);
  return { q: q ? q : undefined, page: parsePage(first(raw, "page")) };
}

export type SubscriptionFilter = "all" | "active" | "ended";

export function parseSubscriptionParams(raw: RawParams) {
  const filter = first(raw, "filter");
  return {
    filter: (filter === "active" || filter === "ended"
      ? filter
      : "all") as SubscriptionFilter,
    page: parsePage(first(raw, "page")),
  };
}

export function studentsHref(params: { q?: string; page?: number }): string {
  const search = new URLSearchParams();
  if (params.q) search.set("q", params.q);
  if (params.page && params.page > 1) search.set("page", String(params.page));
  const query = search.toString();
  return query ? `/admin/students?${query}` : "/admin/students";
}

export function subscriptionsHref(params: {
  filter?: SubscriptionFilter;
  page?: number;
}): string {
  const search = new URLSearchParams();
  if (params.filter && params.filter !== "all") {
    search.set("filter", params.filter);
  }
  if (params.page && params.page > 1) search.set("page", String(params.page));
  const query = search.toString();
  return query ? `/admin/subscriptions?${query}` : "/admin/subscriptions";
}

// The state of a student's plan as an admin reads it. "ended" covers every way of not
// being active (ended by date, cancelled, not started): the database decides with the
// one date rule, this only words it.
export function subscriptionStateText(
  state: "active" | "ended" | "none",
  endsAt: string | null,
): string {
  if (state === "none") return "No plan";
  if (state === "active") {
    return endsAt ? `Active until ${formatDateIst(endsAt)}` : "Active";
  }
  return endsAt
    ? `Not active (last ended ${formatDateIst(endsAt)})`
    : "Not active";
}

// What an admin typed in the mobile field of a student: nothing releases the number, a
// valid Indian number sets it (normalised like signup does), anything else is refused.
export type MobileChange =
  { kind: "release" } | { kind: "set"; mobile: string } | { kind: "invalid" };

export function mobileChange(input: string | undefined): MobileChange {
  if (input === undefined || input.trim() === "") return { kind: "release" };
  const parsed = mobileSchema.safeParse(input);
  return parsed.success
    ? { kind: "set", mobile: parsed.data }
    : { kind: "invalid" };
}

// What the two list functions return (migration 14), checked on arrival: a function that
// changed shape is an error to fix, not a page that silently shows nothing.
export const studentPageSchema = z.object({
  total: z.number().int().min(0),
  rows: z.array(
    z.object({
      id: z.uuid(),
      full_name: z.string(),
      email: z.string(),
      mobile: z.string().nullable(),
      joined: z.string(),
      state: z.enum(["active", "ended", "none"]),
      ends_at: z.string().nullable(),
    }),
  ),
});

export const subscriptionPageSchema = z.object({
  total: z.number().int().min(0),
  rows: z.array(
    z.object({
      id: z.uuid(),
      student_id: z.uuid(),
      full_name: z.string(),
      email: z.string(),
      plan_name: z.string(),
      status: z.enum(["active", "expired", "cancelled"]),
      starts_at: z.string(),
      ends_at: z.string(),
      is_active: z.boolean(),
      order_id: z.string(),
      payment_id: z.string().nullable(),
    }),
  ),
});
