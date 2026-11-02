import { z } from "zod";
import { difficulties, statuses } from "@/lib/validation/questions";

export const PAGE_SIZE = 25;
const MAX_SEARCH_LENGTH = 100;

export type QuestionListParams = {
  subject?: string;
  chapter?: string;
  difficulty?: (typeof difficulties)[number];
  status?: (typeof statuses)[number];
  q?: string;
  page: number;
};

type RawParams = Record<string, string | string[] | undefined>;

// The address bar is user input: take the first value of each parameter and drop
// anything that is not valid instead of failing, so a stale or edited link still
// shows a list (an unknown filter is simply not applied).
export function parseListParams(raw: RawParams): QuestionListParams {
  const first = (key: string) => {
    const value = raw[key];
    return Array.isArray(value) ? value[0] : value;
  };
  const pick = <T>(schema: z.ZodType<T>, key: string): T | undefined => {
    const parsed = schema.safeParse(first(key));
    return parsed.success ? parsed.data : undefined;
  };

  const q = first("q")?.trim().slice(0, MAX_SEARCH_LENGTH);
  const page = Number(first("page"));

  return {
    subject: pick(z.uuid(), "subject"),
    chapter: pick(z.uuid(), "chapter"),
    difficulty: pick(z.enum(difficulties), "difficulty"),
    status: pick(z.enum(statuses), "status"),
    q: q ? q : undefined,
    page: Number.isSafeInteger(page) && page >= 1 ? page : 1,
  };
}

// For a LIKE pattern, % and _ are wildcards and \ is the escape character. A
// search for "50%" must find "50%", not everything that starts with "50".
export function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, (character) => `\\${character}`);
}

// Zero-based, inclusive row range for one page, as Supabase's range() wants it.
export function pageRange(page: number, size = PAGE_SIZE) {
  const from = (page - 1) * size;
  return { from, to: from + size - 1 };
}

export function totalPages(count: number, size = PAGE_SIZE) {
  return Math.max(1, Math.ceil(count / size));
}

// A link to the list with these filters. Defaults are left out to keep it short.
export function listHref(params: Partial<QuestionListParams>): string {
  const search = new URLSearchParams();
  if (params.subject) search.set("subject", params.subject);
  if (params.chapter) search.set("chapter", params.chapter);
  if (params.difficulty) search.set("difficulty", params.difficulty);
  if (params.status) search.set("status", params.status);
  if (params.q) search.set("q", params.q);
  if (params.page && params.page > 1) search.set("page", String(params.page));
  const query = search.toString();
  return query ? `/admin/questions?${query}` : "/admin/questions";
}
