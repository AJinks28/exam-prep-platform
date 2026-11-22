import { z } from "zod";
import { PAGE_SIZE } from "@/lib/admin/question-list";
import { formatDateIst } from "@/lib/format";
import { INDIAN_STATES_AND_UTS } from "@/lib/india-states";
import { mobileSchema } from "@/lib/validation/auth";

// Pure rules for the admin lists of students and subscriptions (W4-05, AC-ADM-06). The
// address bar is user input: anything invalid is dropped, so a stale or edited link
// still shows a list.

export { PAGE_SIZE };
const MAX_SEARCH_LENGTH = 100;
// The same limit as the database check on profiles.college_name (migration 17).
const MAX_COLLEGE_LENGTH = 150;

type RawParams = Record<string, string | string[] | undefined>;

const first = (raw: RawParams, key: string) => {
  const value = raw[key];
  return Array.isArray(value) ? value[0] : value;
};

// Plain digits only ("1e3", "0x10" and "1.5" are not page numbers), and at most 99999: the
// page becomes a database offset, an integer column, and a number that cannot fit would
// make the list throw instead of showing an empty page.
function parsePage(value: string | undefined): number {
  return value !== undefined && /^[1-9]\d{0,4}$/.test(value)
    ? Number(value)
    : 1;
}

// The first value of each key of an address, as the page reads them (`?state=Kerala&state=Goa`
// is Kerala). The download route uses it too, so the file holds what the page showed.
export function firstValues(search: URLSearchParams): Record<string, string> {
  const values: Record<string, string> = {};
  for (const [key, value] of search) {
    if (!(key in values)) values[key] = value;
  }
  return values;
}

export type PlanStateFilter = "none" | "active" | "ended";

const STATE_NAMES: ReadonlySet<string> = new Set(INDIAN_STATES_AND_UTS);

// The students list (DEC-75): a search, a home state, part of a college name, the state of
// the plan, and a page. A state or a plan state that is not one of the listed values is
// dropped, like anything else invalid in the address bar.
export function parseStudentParams(raw: RawParams) {
  const q = first(raw, "q")?.trim().slice(0, MAX_SEARCH_LENGTH);
  const stateRaw = first(raw, "state")?.trim();
  const college = first(raw, "college")?.trim().slice(0, MAX_COLLEGE_LENGTH);
  const planRaw = first(raw, "plan");
  return {
    q: q ? q : undefined,
    state: stateRaw && STATE_NAMES.has(stateRaw) ? stateRaw : undefined,
    college: college ? college : undefined,
    plan: (planRaw === "none" || planRaw === "active" || planRaw === "ended"
      ? planRaw
      : undefined) as PlanStateFilter | undefined,
    page: parsePage(first(raw, "page")),
  };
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

type StudentFilters = {
  q?: string;
  state?: string;
  college?: string;
  plan?: PlanStateFilter;
};

function filterQuery(params: StudentFilters): URLSearchParams {
  const search = new URLSearchParams();
  if (params.q) search.set("q", params.q);
  if (params.state) search.set("state", params.state);
  if (params.college) search.set("college", params.college);
  if (params.plan) search.set("plan", params.plan);
  return search;
}

export function studentsHref(
  params: StudentFilters & { page?: number },
): string {
  const search = filterQuery(params);
  if (params.page && params.page > 1) search.set("page", String(params.page));
  const query = search.toString();
  return query ? `/admin/students?${query}` : "/admin/students";
}

// The download of what the list shows: the same filters, never a page (the file holds every
// student that matches, not one page of them).
export function studentsExportHref(params: StudentFilters): string {
  const query = filterQuery(params).toString();
  return query ? `/admin/students/export?${query}` : "/admin/students/export";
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
  now: Date = new Date(),
): string {
  if (state === "none") return "No plan";
  if (state === "active") {
    return endsAt ? `Active until ${formatDateIst(endsAt)}` : "Active";
  }
  if (!endsAt) return "Not active";
  // A cancelled plan still in date, or one that has not started, ends in the future:
  // nothing has ended, so it is not called a last end.
  return Date.parse(endsAt) > now.getTime()
    ? `Not active (end date ${formatDateIst(endsAt)})`
    : `Not active (last ended ${formatDateIst(endsAt)})`;
}

// Why a plan on the subscriptions list is not active, so the list tells the cases apart
// (the stored status alone says "active" for a plan that ended by its date). Empty for an
// active plan. A cancelled status comes first: it is what an admin did.
export function subscriptionReason(
  row: {
    status: "active" | "expired" | "cancelled";
    starts_at: string;
    ends_at: string;
    is_active: boolean;
  },
  now: Date = new Date(),
): string {
  if (row.is_active) return "";
  if (row.status === "cancelled") return "cancelled";
  if (row.status === "expired") return "marked expired";
  if (Date.parse(row.starts_at) > now.getTime()) return "not started yet";
  return "ended";
}

// What an admin typed in the mobile field of a student: nothing releases the number, a
// valid Indian number sets it (normalised like signup does), anything else is refused.
export type MobileChange =
  { kind: "release" } | { kind: "set"; mobile: string } | { kind: "invalid" };

export function mobileChange(input: string | undefined): MobileChange {
  // A missing field is not an instruction to release (that would free a number for anyone).
  if (input === undefined) return { kind: "invalid" };
  if (input.trim() === "") return { kind: "release" };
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
      // Nullable in auth.users: an account that signs in another way has no email.
      email: z.string().nullable(),
      mobile: z.string().nullable(),
      joined: z.string(),
      state: z.enum(["active", "ended", "none"]),
      ends_at: z.string().nullable(),
      // Migration 19: what the client asked to see about a student (item 7).
      plan_name: z.string().nullable(),
      college_name: z.string().nullable(),
      city: z.string().nullable(),
      home_state: z.string().nullable(),
      referral_code_used: z.string().nullable(),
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
      email: z.string().nullable(),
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
