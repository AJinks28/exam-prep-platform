import Papa from "papaparse";
import { unzipSync } from "fflate";
import { readSheet } from "read-excel-file/node";
import {
  MAX_FILE_BYTES,
  MAX_ROWS,
  MAX_UNCOMPRESSED_BYTES,
  MAX_ZIP_ENTRIES,
} from "@/lib/import/limits";

export type TableResult =
  | { ok: true; table: string[][]; kind: "csv" | "xlsx" }
  | { ok: false; error: string };

// The file name and the browser's content type come from the sender, so the format
// is decided from the bytes: the first four bytes of a zip are "PK\x03\x04".
export function detectKind(buffer: Uint8Array): "xlsx" | "text" {
  const zip =
    buffer.length >= 4 &&
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    buffer[2] === 0x03 &&
    buffer[3] === 0x04;
  return zip ? "xlsx" : "text";
}

// Reads only the zip's central directory (the filter returns false, so nothing is
// inflated) and refuses a file that declares too many entries or too much data. This
// is what stops a decompression bomb: read-excel-file does not limit the size it
// inflates, and a 2 MB file can expand to 1.5 GB. A file whose headers understate the
// size is refused by the reader itself (it fails once the real data runs past the
// declared size), so the two checks cover each other.
export function checkZipSize(
  buffer: Uint8Array,
): { ok: true } | { ok: false; error: string } {
  let entries = 0;
  let declared = 0;
  try {
    unzipSync(buffer, {
      filter: (file) => {
        entries += 1;
        declared += file.originalSize;
        return false;
      },
    });
  } catch {
    return { ok: false, error: "This is not a readable .xlsx file." };
  }
  if (entries > MAX_ZIP_ENTRIES || declared > MAX_UNCOMPRESSED_BYTES) {
    return {
      ok: false,
      error:
        "This file expands to far more data than a question sheet should hold, so it was not opened.",
    };
  }
  return { ok: true };
}

// A cell as plain text. Numbers lose Excel's formatting (a text column with leading
// zeros must be formatted as text in Excel before typing), dates become yyyy-mm-dd.
export function cellToString(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value);
}

const TOO_MANY_ROWS = `The file has more than ${MAX_ROWS.toLocaleString("en-IN")} questions. Split it into smaller files.`;

function readCsv(buffer: Uint8Array): TableResult {
  let text: string;
  try {
    // Strict: a Windows-1252 file (older Excel "CSV") would turn into garbled text.
    text = new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  } catch {
    return {
      ok: false,
      error:
        'This file is not UTF-8 text. In Excel use "Save as", then "CSV UTF-8 (Comma delimited)".',
    };
  }
  // A text file never holds NUL bytes; a binary file that is not a zip does.
  if (text.includes("\u0000")) {
    return { ok: false, error: "This is not a CSV or .xlsx file." };
  }

  // Blank lines are kept (not skipped by the parser) so that row numbers in the
  // preview are the numbers the admin sees in Excel. Up to 5,000 blank lines may sit
  // between questions; reading stops there so a huge file cannot be parsed in full.
  const lineLimit = MAX_ROWS + 1 + 5000;
  const parsed = Papa.parse<string[]>(text.replace(/^\uFEFF/, ""), {
    delimitersToGuess: [",", ";", "\t"],
    // One line more than the limit tells a file at the limit from a longer one.
    preview: lineLimit + 1,
  });
  if (parsed.errors.some((error) => error.type === "Quotes")) {
    return {
      ok: false,
      error:
        "A quoted value in the file is not closed. Check the quotation marks.",
    };
  }

  // Trailing blank lines (a final newline, or empty rows Excel exports) are not rows.
  const rows = parsed.data.map((row) => row.map(cellToString));
  while (
    rows.length > 0 &&
    rows[rows.length - 1].every((c) => c.trim() === "")
  ) {
    rows.pop();
  }
  const filled = rows.filter((row) => row.some((cell) => cell.trim() !== ""));
  if (filled.length > MAX_ROWS + 1 || parsed.data.length > lineLimit) {
    return { ok: false, error: TOO_MANY_ROWS };
  }
  return { ok: true, kind: "csv", table: rows };
}

async function readXlsx(buffer: Uint8Array): Promise<TableResult> {
  const size = checkZipSize(buffer);
  if (!size.ok) return size;

  let rows: unknown[][];
  try {
    rows = (await readSheet(Buffer.from(buffer))) as unknown[][];
  } catch (error) {
    // The library's own messages are technical; the name tells the cause.
    const name = error instanceof Error ? error.name : "";
    return {
      ok: false,
      error:
        name === "InvalidInputError" || name === "InvalidSpreadsheetError"
          ? "This is not a readable .xlsx file."
          : "The file could not be read. Check that it is a valid .xlsx file.",
    };
  }
  if (rows.length > MAX_ROWS + 1) return { ok: false, error: TOO_MANY_ROWS };
  return {
    ok: true,
    kind: "xlsx",
    table: rows.map((row) => row.map(cellToString)),
  };
}

// The whole upload pipeline up to a table of text cells: size, format, safety, rows.
// The first sheet of a workbook is read.
export async function readTable(buffer: Uint8Array): Promise<TableResult> {
  if (buffer.length === 0) return { ok: false, error: "The file is empty." };
  if (buffer.length > MAX_FILE_BYTES) {
    return { ok: false, error: "The file is larger than 5 MB." };
  }
  return detectKind(buffer) === "xlsx" ? readXlsx(buffer) : readCsv(buffer);
}
