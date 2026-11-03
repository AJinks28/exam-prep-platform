import { strToU8, unzipSync, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import {
  cellToString,
  checkZipSize,
  detectDelimiter,
  detectKind,
  measureSheet,
  readTable,
  sanitizeXlsx,
} from "@/lib/import/file";
import {
  MAX_BLANK_ROWS,
  MAX_COLUMNS,
  MAX_FILE_BYTES,
  MAX_ROWS,
  MAX_UNCOMPRESSED_BYTES,
  MAX_ZIP_ENTRIES,
} from "@/lib/import/limits";
import { validateTable, type Catalog } from "@/lib/import/rows";
import { templateCsv } from "@/lib/import/template";

const text = (value: string) => strToU8(value);
const unzipSyncNames = (zip: Uint8Array) => unzipSync(zip);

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
  return workbook(
    `<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${body}</sheetData></worksheet>`,
  );
}

// The same workbook around any sheet XML, plus optional extra parts.
function workbook(
  sheetXml: string,
  extra: Record<string, Uint8Array> = {},
): Uint8Array {
  return zipSync({
    ...extra,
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
    "xl/worksheets/sheet1.xml": text(sheetXml),
  });
}

// A sheet of single-cell rows, plus one cell named by `farCell` in the first row.
function sheetWithCells(rows: number, farCell?: string): string {
  let body = `<row r="1"><c r="A1" t="inlineStr"><is><t>h</t></is></c>${
    farCell ? `<c r="${farCell}1" t="inlineStr"><is><t>x</t></is></c>` : ""
  }</row>`;
  for (let r = 2; r <= rows; r++) {
    body += `<row r="${r}"><c r="A${r}" t="inlineStr"><is><t>x</t></is></c></row>`;
  }
  return `<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${body}</sheetData></worksheet>`;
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

describe("checkZipSize: many entries add up", () => {
  it("counts every entry, so 31 entries of 1 MB are refused although each is small", () => {
    const files: Record<string, Uint8Array> = {};
    for (let i = 0; i < 31; i++) {
      files[`part${i}.xml`] = new Uint8Array(1024 * 1024);
    }
    expect(31 * 1024 * 1024).toBeGreaterThan(MAX_UNCOMPRESSED_BYTES);
    expect(checkZipSize(zipSync(files, { level: 9 })).ok).toBe(false);
  });

  it("accepts the same entries when they stay under the limit", () => {
    const files: Record<string, Uint8Array> = {};
    for (let i = 0; i < 20; i++) {
      files[`part${i}.xml`] = new Uint8Array(1024 * 1024);
    }
    expect(checkZipSize(zipSync(files, { level: 9 })).ok).toBe(true);
  });
});

describe("a forged zip index (parser differential)", () => {
  // Keep the entries but replace the central directory with an end record that
  // claims there are none: a parser that reads the entries one by one would still
  // find them, the one that reads the index finds nothing.
  function withEmptyIndex(zip: Uint8Array): Uint8Array {
    let at = -1;
    for (let i = 0; i + 3 < zip.length; i++) {
      if (
        zip[i] === 0x50 &&
        zip[i + 1] === 0x4b &&
        zip[i + 2] === 1 &&
        zip[i + 3] === 2
      ) {
        at = i;
        break;
      }
    }
    const end = new Uint8Array(22);
    new DataView(end.buffer).setUint32(0, 0x06054b50, true);
    const out = new Uint8Array(at + end.length);
    out.set(zip.subarray(0, at));
    out.set(end, at);
    return out;
  }

  it("is refused instead of being handed to the reader", async () => {
    const forged = withEmptyIndex(xlsx([["a"], ["b"]]));
    expect(sanitizeXlsx(forged).ok).toBe(false);
    expect(await readTable(forged)).toMatchObject({ ok: false });
  });

  it("gives the reader a zip built here: only data parts, nothing else", () => {
    const upload = workbook(sheetWithCells(3), {
      "xl/media/image1.png": new Uint8Array(2000).fill(7),
      "xl/vbaProject.bin": new Uint8Array(500).fill(9),
    });
    const result = sanitizeXlsx(upload);
    if (!result.ok) throw new Error("expected a clean zip");
    const names = Object.keys(unzipSyncNames(result.zip)).sort();
    expect(names).toEqual([
      "[Content_Types].xml",
      "_rels/.rels",
      "xl/_rels/workbook.xml.rels",
      "xl/workbook.xml",
      "xl/worksheets/sheet1.xml",
    ]);
  });

  it("still reads a workbook that carries images and other binary parts", async () => {
    const upload = workbook(sheetWithCells(3), {
      "xl/media/image1.png": new Uint8Array(2000).fill(7),
    });
    expect(await readTable(upload)).toMatchObject({
      ok: true,
      kind: "xlsx",
      table: [["h"], ["x"], ["x"]],
    });
  });
});

describe("measureSheet", () => {
  it("measures an ordinary sheet", () => {
    expect(measureSheet(sheetWithCells(10))).toEqual({
      rows: 10,
      maxRowNumber: 10,
      maxColumns: 1,
    });
  });

  it("sees a cell far to the right through its reference", () => {
    expect(measureSheet(sheetWithCells(5, "XFD")).maxColumns).toBe(16384);
    expect(measureSheet(sheetWithCells(5, "AA")).maxColumns).toBe(27);
    expect(measureSheet(sheetWithCells(5, "ZZZZ")).maxColumns).toBeGreaterThan(
      MAX_COLUMNS,
    );
    // A reference far longer than any column: never read as small.
    expect(
      measureSheet(sheetWithCells(5, "ZZZZZZZZZZZZZZZZ")).maxColumns,
    ).toBeGreaterThan(MAX_COLUMNS);
  });

  it("counts cells in a row that have no reference at all", () => {
    const cells = "<c/>".repeat(250);
    expect(
      measureSheet(`<sheetData><row>${cells}</row></sheetData>`).maxColumns,
    ).toBe(250);
  });

  it("is not fooled by element prefixes or by <cols> and <col>", () => {
    const prefixed =
      '<x:sheetData><x:row r="1"><x:c r="A1"/><x:c r="CV1"/></x:row></x:sheetData>';
    expect(measureSheet(prefixed).maxColumns).toBe(100);
    const columns =
      '<cols><col min="1" max="16384"/></cols><sheetData><row r="1"><c r="A1"/></row></sheetData>';
    expect(measureSheet(columns).maxColumns).toBe(1);
  });

  it("finds the highest row a sheet claims, even with few rows", () => {
    expect(
      measureSheet(
        '<sheetData><row r="1"><c r="A1"/></row><row r="900000"><c r="A900000"/></row></sheetData>',
      ).maxRowNumber,
    ).toBe(900000);
  });
});

describe("readTable: the shape of a sheet", () => {
  it("refuses one far-right cell that would pad every row to 16,384 columns", async () => {
    const result = await readTable(workbook(sheetWithCells(3000, "XFD")));
    expect(result.ok).toBe(false);
    expect(result.ok ? "" : result.error).toContain("columns");
  });

  it("accepts a sheet of exactly 100 columns", async () => {
    const wide = `<row r="1">${Array.from({ length: MAX_COLUMNS }, (_, i) => {
      let n = i + 1;
      let letters = "";
      while (n > 0) {
        letters = String.fromCharCode(65 + ((n - 1) % 26)) + letters;
        n = Math.floor((n - 1) / 26);
      }
      return `<c r="${letters}1" t="inlineStr"><is><t>x</t></is></c>`;
    }).join("")}</row>`;
    const sheet = `<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${wide}</sheetData></worksheet>`;
    expect(await readTable(workbook(sheet))).toMatchObject({ ok: true });
  });

  it("refuses a row far below the limit, before building 900,000 empty rows", async () => {
    const sheet =
      '<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>h</t></is></c></row><row r="900000"><c r="A900000" t="inlineStr"><is><t>x</t></is></c></row></sheetData></worksheet>';
    const result = await readTable(workbook(sheet));
    expect(result.ok).toBe(false);
    expect(MAX_ROWS + 1 + MAX_BLANK_ROWS).toBeLessThan(900000);
  });
});

describe("the row limit is the same for .xlsx and .csv", () => {
  it("allows blank separator rows in a workbook of 3,000 questions", async () => {
    const rows: (string | number)[][] = [["subject"]];
    for (let i = 0; i < 3000; i++) rows.push(["q"], []);
    const result = await readTable(xlsx(rows));
    expect(result.ok).toBe(true);
  });

  it("refuses 5,001 questions in a CSV and accepts 5,000", async () => {
    const make = (n: number) => text("a\n" + "x\n".repeat(n));
    expect((await readTable(make(MAX_ROWS))).ok).toBe(true);
    expect((await readTable(make(MAX_ROWS + 1))).ok).toBe(false);
  });
});

describe("detectDelimiter", () => {
  it("decides from the header, not from commas in the questions", () => {
    expect(detectDelimiter("a,b,c\n1,2,3")).toBe(",");
    expect(detectDelimiter("a;b;c\n1;2;3")).toBe(";");
    expect(detectDelimiter("a\tb\tc\n1\t2\t3")).toBe("\t");
    expect(detectDelimiter("a;b;c\nIf x, y, z, w, v, u, t")).toBe(";");
  });

  it("falls back to a comma for a header with no separator or no text", () => {
    expect(detectDelimiter("subject")).toBe(",");
    expect(detectDelimiter("")).toBe(",");
    expect(detectDelimiter("\n\na;b\n")).toBe(";");
  });

  it("reads a semicolon file whose questions contain commas", async () => {
    const header =
      "subject;chapter;question;option_a;option_b;option_c;option_d;option_e;correct_option;explanation;difficulty";
    const row =
      "Mathematics;Algebra;If x + y = 10, and x - y = 2, what is x?;4;6;8;10;;B;Add the equations, then halve.;easy";
    const result = await readTable(text(`${header}\n${row}\n`));
    expect(result).toMatchObject({ ok: true });
    if (!result.ok) return;
    expect(result.table[0]).toHaveLength(11);
    expect(result.table[1][2]).toBe("If x + y = 10, and x - y = 2, what is x?");
  });

  it("reads a tab-separated file", async () => {
    const result = await readTable(text("a\tb\tc\n1,5\t2\t3\n"));
    expect(result).toMatchObject({
      ok: true,
      table: [
        ["a", "b", "c"],
        ["1,5", "2", "3"],
      ],
    });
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
