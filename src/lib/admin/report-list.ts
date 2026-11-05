import { reportStatusFilterSchema } from "@/lib/validation/reports";

type ReportStatus = "open" | "resolved" | "dismissed";

export type ReportListParams = { status: ReportStatus; page: number };

type RawParams = Record<string, string | string[] | undefined>;

// The address bar is user input: take the first value, and fall back to the open
// reports and the first page for anything that is not valid, so a stale or edited
// link still shows a list.
export function parseReportListParams(raw: RawParams): ReportListParams {
  const first = (key: string) => {
    const value = raw[key];
    return Array.isArray(value) ? value[0] : value;
  };
  const status = reportStatusFilterSchema.safeParse(first("status"));
  const page = Number(first("page"));
  return {
    status: status.success ? status.data : "open",
    page: Number.isSafeInteger(page) && page >= 1 ? page : 1,
  };
}

// A link to the list. The defaults (open reports, page 1) are left out.
export function reportsHref(params: Partial<ReportListParams>): string {
  const search = new URLSearchParams();
  if (params.status && params.status !== "open") {
    search.set("status", params.status);
  }
  if (params.page && params.page > 1) search.set("page", String(params.page));
  const query = search.toString();
  return query ? `/admin/reports?${query}` : "/admin/reports";
}
