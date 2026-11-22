import { z } from "zod";

// The students file an admin downloads (DEC-75). Pure, so every rule is tested. The file
// holds personal data and is opened in a spreadsheet, so two things matter beyond plain
// CSV: a cell that a spreadsheet would run as a formula is neutralised (a student can type
// =HYPERLINK(...) as a college name), and the file starts with a byte order mark so Excel
// reads names in Indian scripts as the text they are.

// What admin_export_students returns for each student (migration 19), checked on arrival.
export const exportSchema = z.object({
  count: z.number().int().min(0),
  rows: z.array(
    z.object({
      full_name: z.string(),
      email: z.string().nullable(),
      mobile: z.string().nullable(),
      college_name: z.string().nullable(),
      city: z.string().nullable(),
      home_state: z.string().nullable(),
      joined: z.string(),
      plan_name: z.string().nullable(),
      plan_state: z.enum(["active", "ended", "none"]),
      plan_starts_at: z.string().nullable(),
      plan_ends_at: z.string().nullable(),
      referral_code_used: z.string().nullable(),
    }),
  ),
});

export type ExportRow = z.infer<typeof exportSchema>["rows"][number];

export const CSV_HEADER = [
  "Name",
  "Email",
  "Mobile",
  "College",
  "City",
  "State",
  "Joined",
  "Plan",
  "Plan status",
  "Plan starts",
  "Plan ends",
  "Referral code used",
] as const;

// A spreadsheet runs a cell that starts with one of these as a formula. A single quote in
// front makes it text (the quote is shown in some viewers: the price of safety). A tab or
// a carriage return at the start is treated the same way by some of them.
const FORMULA_START = /^[=+\-@\t\r]/;

export function neutralise(value: string): string {
  return FORMULA_START.test(value) ? `'${value}` : value;
}

// RFC 4180: a field with a comma, a quote, a line break, or a space at either end is quoted,
// and a quote inside it is doubled.
export function csvField(value: string | null | undefined): string {
  const text = neutralise(value ?? "");
  return /[",\r\n]|^\s|\s$/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

// A date as the day in Indian Standard Time, 2026-11-21, whatever zone the server runs in.
export function istDate(value: string | null): string {
  if (!value) return "";
  return new Date(value).toLocaleDateString("en-CA", {
    timeZone: "Asia/Kolkata",
  });
}

const PLAN_STATUS = {
  none: "No plan",
  active: "Active",
  ended: "Not active",
} as const;

export function studentsCsv(rows: readonly ExportRow[]): string {
  const lines = [CSV_HEADER.map((h) => csvField(h)).join(",")];
  for (const row of rows) {
    lines.push(
      [
        row.full_name,
        row.email,
        row.mobile,
        row.college_name,
        row.city,
        row.home_state,
        istDate(row.joined),
        row.plan_name,
        PLAN_STATUS[row.plan_state],
        istDate(row.plan_starts_at),
        istDate(row.plan_ends_at),
        row.referral_code_used,
      ]
        .map((cell) => csvField(cell))
        .join(","),
    );
  }
  // CRLF between lines, as the format says, and the byte order mark first.
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

export function exportFileName(now: Date = new Date()): string {
  return `students-${istDate(now.toISOString())}.csv`;
}
