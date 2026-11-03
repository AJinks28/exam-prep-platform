import Papa from "papaparse";
import { strFromU8, unzipSync, zipSync } from "fflate";
import { readSheet } from "read-excel-file/node";
import {
  MAX_BLANK_ROWS,
  MAX_COLUMNS,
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
// inflated) and refuses a file that declares too many entries or too much data.
// This is the first, cheap gate against decompression bombs; sanitizeXlsx below is
// the one that makes the answer safe for the reader.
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

const TOO_MANY_ROWS = `The file has more than ${MAX_ROWS.toLocaleString("en-IN")} questions. Split it into smaller files.`;

// "A" is 1, "Z" is 26, "AA" is 27, "XFD" (the last column Excel has) is 16,384.
// Anything longer than three letters is returned as a huge number: it is refused.
function columnNumber(letters: string): number {
  if (letters.length > 3) return Number.MAX_SAFE_INTEGER;
  let n = 0;
  for (const ch of letters.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n;
}

export type SheetShape = {
  // <row> elements present.
  rows: number;
  // The highest row number a <row r="..."> claims (rows are numbered, and gaps are
  // filled with empty rows when the sheet is read).
  maxRowNumber: number;
  // The widest row: the most cells in one row, or the furthest column a cell names.
  maxColumns: number;
};

// How big a sheet will be once read, measured from its XML without building rows.
// read-excel-file pads every row to the widest row, so a 20 KB file with one cell in
// column XFD and 5,000 short rows becomes 80 million slots. Element prefixes
// (<x:c>) are accepted. An attribute value cannot hold "<", so a tag is never hidden
// inside one; text that only looks like a tag (CDATA) can only over-count.
export function measureSheet(xml: string): SheetShape {
  const tag = /<(?:[A-Za-z_][\w.-]*:)?(row|c)\b([^>]*)>/g;
  let rows = 0;
  let rowNumber = 0;
  let maxRowNumber = 0;
  let cellsInRow = 0;
  let maxColumns = 0;

  for (let match = tag.exec(xml); match; match = tag.exec(xml)) {
    const attributes = match[2];
    if (match[1] === "row") {
      rows += 1;
      const claimed = /\br="(\d+)"/.exec(attributes);
      rowNumber = claimed ? Number(claimed[1]) : rowNumber + 1;
      maxRowNumber = Math.max(maxRowNumber, rowNumber);
      cellsInRow = 0;
    } else {
      cellsInRow += 1;
      const ref = /\br="([A-Za-z]+)\d*"/.exec(attributes);
      maxColumns = Math.max(
        maxColumns,
        cellsInRow,
        ref ? columnNumber(ref[1]) : 0,
      );
    }
  }
  return { rows, maxRowNumber, maxColumns };
}

// Only the parts of a workbook that hold data: XML and relationship files. Images,
// macros and embedded files are not needed and are not carried over.
function isWantedPart(name: string): boolean {
  return (
    name.length <= 200 &&
    /\.(xml|rels)$/i.test(name) &&
    !name.includes("..") &&
    !name.includes("\\") &&
    !name.startsWith("/")
  );
}

// The reader gets a zip that this code built, never the upload itself. read-excel-file
// unzips with a different parser (it follows each entry's own header, while the check
// above follows the central directory), and the two can disagree: a forged file whose
// index lists nothing, or something tiny, still inflated to gigabytes in the reader.
// Here fflate extracts the data parts once, bounded by the sizes the index declares
// (it cuts an entry off at its declared size), the sheets are measured, and a clean
// stored zip is written from exactly those bytes. A forged or truncated entry is
// either absent, cut short, or an error: never more than the declared total.
export function sanitizeXlsx(
  buffer: Uint8Array,
): { ok: true; zip: Uint8Array } | { ok: false; error: string } {
  const size = checkZipSize(buffer);
  if (!size.ok) return size;

  let parts: Record<string, Uint8Array>;
  try {
    parts = unzipSync(buffer, { filter: (file) => isWantedPart(file.name) });
  } catch {
    return { ok: false, error: "This is not a readable .xlsx file." };
  }

  for (const [name, bytes] of Object.entries(parts)) {
    if (!/^xl\/worksheets\/[^/]+\.xml$/i.test(name)) continue;
    const shape = measureSheet(strFromU8(bytes));
    if (shape.maxColumns > MAX_COLUMNS) {
      return {
        ok: false,
        error: `The sheet has more than ${MAX_COLUMNS} columns. Delete the empty columns on the right, or copy the questions to a new sheet.`,
      };
    }
    if (
      shape.rows > MAX_ROWS + 1 + MAX_BLANK_ROWS ||
      shape.maxRowNumber > MAX_ROWS + 1 + MAX_BLANK_ROWS
    ) {
      return { ok: false, error: TOO_MANY_ROWS };
    }
  }
  if (Object.keys(parts).length === 0) {
    return { ok: false, error: "This is not a readable .xlsx file." };
  }
  return { ok: true, zip: zipSync(parts, { level: 0 }) };
}

// A cell as plain text. Numbers lose Excel's formatting (a text column with leading
// zeros must be formatted as text in Excel before typing), dates become yyyy-mm-dd.
export function cellToString(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value);
}

// Which separator a CSV uses, decided from its first non-blank line only. Papa Parse
// can guess from the whole file, but a question such as "If x + y = 10, and x - y = 2"
// holds commas of its own and tips the guess to "," in a semicolon file. A header holds
// column names, which do not. The separator that occurs most often wins; a tie is ",".
export function detectDelimiter(text: string): string {
  const header = /^[^\r\n]*\S[^\r\n]*/m.exec(text)?.[0] ?? "";
  let best = ",";
  let bestCount = header.split(",").length - 1;
  for (const candidate of [";", "\t"]) {
    const count = header.split(candidate).length - 1;
    if (count > bestCount) {
      best = candidate;
      bestCount = count;
    }
  }
  return best;
}

// Common to both formats: drop trailing blank rows (a final newline, or empty rows an
// export adds), then enforce the row limit on rows that have something in them.
// Blank rows between questions are kept, so row numbers are the spreadsheet's.
function finishTable(raw: unknown[][]): TableResult {
  const rows = raw.map((row) => row.map(cellToString));
  while (
    rows.length > 0 &&
    rows[rows.length - 1].every((cell) => cell.trim() === "")
  ) {
    rows.pop();
  }
  const filled = rows.filter((row) => row.some((cell) => cell.trim() !== ""));
  if (filled.length > MAX_ROWS + 1) return { ok: false, error: TOO_MANY_ROWS };
  return { ok: true, kind: "csv", table: rows };
}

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
  text = text.replace(/^\uFEFF/, "");

  // Blank lines are kept (not skipped by the parser) so that row numbers in the
  // preview are the numbers the admin sees in Excel. Up to MAX_BLANK_ROWS blank lines
  // may sit between questions; reading stops there so a huge file is not parsed in full.
  const lineLimit = MAX_ROWS + 1 + MAX_BLANK_ROWS;
  const parsed = Papa.parse<string[]>(text, {
    delimiter: detectDelimiter(text),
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
  if (parsed.data.length > lineLimit)
    return { ok: false, error: TOO_MANY_ROWS };
  return finishTable(parsed.data);
}

async function readXlsx(buffer: Uint8Array): Promise<TableResult> {
  const clean = sanitizeXlsx(buffer);
  if (!clean.ok) return clean;

  let rows: unknown[][];
  try {
    rows = (await readSheet(Buffer.from(clean.zip))) as unknown[][];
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
  const table = finishTable(rows);
  return table.ok ? { ...table, kind: "xlsx" } : table;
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
