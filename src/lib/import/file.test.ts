import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import {
  cellToString,
  checkZipSize,
  detectKind,
  readTable,
} from "@/lib/import/file";
import {
  MAX_FILE_BYTES,
  MAX_ROWS,
  MAX_UNCOMPRESSED_BYTES,
  MAX_ZIP_ENTRIES,
} from "@/lib/import/limits";
import { validateTable, type Catalog } from "@/lib/import/rows";
import { templateCsv } from "@/lib/import/template";

const text = (value: string) => strToU8(value);

// A minimal real workbook (inline strings and numbers), so the .xlsx path is
// exercised end to end without fixture files.
function xlsx(rows: (string | number)[][]): Uint8Array {
  const letters = "ABCDEFGHIJKLMNOP";
  const body = rows
    .map(
      (row, r) =>
        `<row r="${r + 1}">` +
        row
          .map((value, c) => {
            const ref = `${letters[c]}${r + 1}`;
            return typeof value === "number"
              ? `<c r="${ref}"><v>${value}</v></c>`
              : `<c r="${ref}" t="inlineStr"><is><t>${value
                  .replace(/&/g, "&amp;")
                  .replace(/</g, "&lt;")}</t></is></c>`;
          })
          .join("") +
        "</row>",
    )
    .join("");
  return zipSync({
    "[Content_Types].xml": text(
      '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
    ),
    "_rels/.rels": text(
      '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    ),
    "xl/workbook.xml": text(
      '<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Questions" sheetId="1" r:id="rId1"/></sheets></workbook>',
    ),
    "xl/_rels/workbook.xml.rels": text(
      '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
    ),
    "xl/worksheets/sheet1.xml": text(
      `<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${body}</sheetData></worksheet>`,
    ),
  });
}

describe("detectKind", () => {
  it("decides from the bytes, not from a name", () => {
    expect(detectKind(xlsx([["a"]]))).toBe("xlsx");
    expect(detectKind(text("subject,chapter\n"))).toBe("text");
    expect(detectKind(new Uint8Array([0x50, 0x4b]))).toBe("text");
    expect(detectKind(new Uint8Array())).toBe("text");
  });
});

describe("cellToString", () => {
  it("turns every cell type into text", () => {
    expect(cellToString(null)).toBe("");
    expect(cellToString(undefined)).toBe("");
    expect(cellToString("x")).toBe("x");
    expect(cellToString(4)).toBe("4");
    expect(cellToString(0.5)).toBe("0.5");
    expect(cellToString(true)).toBe("true");
    expect(cellToString(new Date("2026-11-02T00:00:00Z"))).toBe("2026-11-02");
  });
});

describe("checkZipSize (decompression bombs)", () => {
  it("accepts an ordinary workbook", () => {
    expect(checkZipSize(xlsx([["a", "b"]]))).toEqual({ ok: true });
  });

  it("refuses a file that declares more data than the limit, without inflating it", () => {
    // 40 MB of zeros compresses to a few KB: the classic bomb shape.
    const bomb = zipSync(
      {
        "xl/worksheets/sheet1.xml": new Uint8Array(
          MAX_UNCOMPRESSED_BYTES + 1024 * 1024,
        ),
      },
      { level: 9 },
    );
    expect(bomb.length).toBeLessThan(200 * 1024);
    const result = checkZipSize(bomb);
    expect(result.ok).toBe(false);
  });

  it("refuses too many entries", () => {
    const files: Record<string, Uint8Array> = {};
    for (let i = 0; i <= MAX_ZIP_ENTRIES; i++) files[`f${i}.xml`] = text("x");
    expect(checkZipSize(zipSync(files)).ok).toBe(false);
  });

  it("refuses bytes that only start like a zip", () => {
    const junk = new Uint8Array(500).map((_, i) => (i * 37) % 251);
    junk.set([0x50, 0x4b, 0x03, 0x04]);
    expect(checkZipSize(junk).ok).toBe(false);
  });
});

describe("readTable: .xlsx", () => {
  it("reads text and number cells as text", async () => {
    const result = await readTable(
      xlsx([
        ["subject", "option_a"],
        ["Mathematics", 4],
      ]),
    );
    expect(result).toEqual({
      ok: true,
      kind: "xlsx",
      table: [
        ["subject", "option_a"],
        ["Mathematics", "4"],
      ],
    });
  });

  it("refuses a bomb before parsing and a broken zip with a plain message", async () => {
    const bomb = zipSync(
      {
        "xl/worksheets/sheet1.xml": new Uint8Array(
          MAX_UNCOMPRESSED_BYTES + 1024 * 1024,
        ),
      },
      { level: 9 },
    );
    const refused = await readTable(bomb);
    expect(refused.ok).toBe(false);

    const broken = new Uint8Array(300).map((_, i) => i % 256);
    broken.set([0x50, 0x4b, 0x03, 0x04]);
    const result = await readTable(broken);
    expect(result).toMatchObject({ ok: false });
  });

  it("refuses a workbook with more rows than allowed", async () => {
    const rows: (string | number)[][] = [["a"]];
    for (let i = 0; i < MAX_ROWS + 1; i++) rows.push(["x"]);
    const result = await readTable(xlsx(rows));
    expect(result).toMatchObject({ ok: false });
    expect(result.ok ? "" : result.error).toContain("5,000");
  });

  it("accepts exactly the maximum number of rows", async () => {
    const rows: (string | number)[][] = [["a"]];
    for (let i = 0; i < MAX_ROWS; i++) rows.push(["x"]);
    const result = await readTable(xlsx(rows));
    expect(result.ok).toBe(true);
  });
});

describe("readTable: .csv", () => {
  it("reads quoted commas and line breaks, and a UTF-8 byte order mark", async () => {
    const csv = `\uFEFFsubject,question\r\nMathematics,"What is 1,000?\r\nSecond line"\r\n`;
    const result = await readTable(text(csv));
    expect(result).toEqual({
      ok: true,
      kind: "csv",
      table: [
        ["subject", "question"],
        ["Mathematics", "What is 1,000?\r\nSecond line"],
      ],
    });
  });

  it("reads a semicolon file (Excel in many locales)", async () => {
    const result = await readTable(text("a;b;c\n1;2;3\n"));
    expect(result).toMatchObject({
      ok: true,
      table: [
        ["a", "b", "c"],
        ["1", "2", "3"],
      ],
    });
  });

  it("keeps blank lines in place so row numbers match the spreadsheet, and drops trailing ones", async () => {
    const result = await readTable(text("a,b\n\n1,2\n,\n\n"));
    expect(result).toMatchObject({
      ok: true,
      table: [["a", "b"], [""], ["1", "2"]],
    });
  });

  it("numbers a problem row by its position in the file, blank lines included", async () => {
    const csv =
      "subject,chapter,question,option_a,option_b,correct_option,explanation,difficulty\n" +
      "Mathematics,Algebra,Fine?,1,2,A,Yes,easy\n" +
      "\n" +
      ",,,,,,,\n" +
      "Mathematics,Algebra,Broken?,1,2,A,,easy\n";
    const read = await readTable(text(csv));
    if (!read.ok) throw new Error("unreadable");
    const catalog: Catalog = {
      subjects: [
        { id: "11111111-1111-4111-8111-111111111111", name: "Mathematics" },
      ],
      chapters: [
        {
          id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
          subjectId: "11111111-1111-4111-8111-111111111111",
          name: "Algebra",
        },
      ],
    };
    const check = validateTable(read.table, catalog, new Map());
    expect(check.valid.map((r) => r.row)).toEqual([2]);
    // The broken question is on line 5 of the file.
    expect(check.issues).toEqual([
      { row: 5, column: "explanation", message: "Enter an explanation." },
    ]);
  });

  it("does not count blank lines against the row limit", async () => {
    const lines = ["a"];
    for (let i = 0; i < MAX_ROWS; i++) lines.push("x", "");
    const result = await readTable(text(lines.join("\n")));
    expect(result.ok).toBe(true);
  });

  it("refuses text that is not UTF-8 and says how to fix it", async () => {
    // "Price " followed by the Windows-1252 euro sign.
    const result = await readTable(
      new Uint8Array([0x61, 0x2c, 0x62, 0x0a, 0x50, 0x80, 0x0a]),
    );
    expect(result.ok).toBe(false);
    expect(result.ok ? "" : result.error).toContain("CSV UTF-8");
  });

  it("refuses binary data that is not a zip", async () => {
    const result = await readTable(
      new Uint8Array([0x61, 0x2c, 0x00, 0x62, 0x0a]),
    );
    expect(result).toMatchObject({ ok: false });
  });

  it("refuses an unclosed quote", async () => {
    const result = await readTable(text('a,b\n"never closed,2\n'));
    expect(result.ok ? "" : result.error).toContain("quoted value");
  });

  it("refuses more rows than allowed, and stops reading early", async () => {
    const big = "a\n" + "x\n".repeat(MAX_ROWS + 5);
    const result = await readTable(text(big));
    expect(result.ok).toBe(false);
    expect(result.ok ? "" : result.error).toContain("5,000");
  });

  it("accepts exactly the maximum number of rows", async () => {
    const result = await readTable(text("a\n" + "x\n".repeat(MAX_ROWS)));
    expect(result.ok).toBe(true);
  });
});

describe("readTable: the file as a whole", () => {
  it("refuses an empty file and a file over 5 MB", async () => {
    expect(await readTable(new Uint8Array())).toMatchObject({
      ok: false,
      error: "The file is empty.",
    });
    const result = await readTable(new Uint8Array(MAX_FILE_BYTES + 1));
    expect(result).toMatchObject({
      ok: false,
      error: "The file is larger than 5 MB.",
    });
  });

  it("reads a real workbook whatever it is called (the name is never consulted)", async () => {
    // The same bytes work as .csv-named or .xlsx-named: readTable only sees bytes.
    const result = await readTable(xlsx([["a"], ["b"]]));
    expect(result).toMatchObject({ ok: true, kind: "xlsx" });
  });
});

describe("the downloadable template", () => {
  const catalog: Catalog = { subjects: [], chapters: [] };

  it("starts with a byte order mark so Excel reads it as UTF-8", () => {
    expect(templateCsv().charCodeAt(0)).toBe(0xfeff);
  });

  it("has every column and reads back through the same pipeline", async () => {
    const result = await readTable(text(templateCsv()));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const check = validateTable(result.table, catalog, new Map());
    expect(check.headerError).toBeUndefined();
    expect(check.ignoredColumns).toEqual([]);
    expect(check.total).toBe(2);
  });

  it("imports cleanly once its example subject and chapter exist", async () => {
    const result = await readTable(text(templateCsv()));
    if (!result.ok) throw new Error("template unreadable");
    const withExample: Catalog = {
      subjects: [
        { id: "11111111-1111-4111-8111-111111111111", name: "Example subject" },
      ],
      chapters: [
        {
          id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
          subjectId: "11111111-1111-4111-8111-111111111111",
          name: "Example chapter",
        },
      ],
    };
    const check = validateTable(result.table, withExample, new Map());
    expect(check.issues).toEqual([]);
    expect(check.valid.map((r) => r.status)).toEqual(["published", "draft"]);
  });
});
