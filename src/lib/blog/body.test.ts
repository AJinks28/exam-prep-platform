import { describe, expect, it } from "vitest";
import {
  MAX_TABLE_COLUMNS,
  parseBody,
  parseInline,
  type Block,
} from "@/lib/blog/body";

const plain = (text: string) => [{ text, bold: false }];
const texts = (cells: { text: string }[][]) =>
  cells.map((cell) => cell.map((part) => part.text).join(""));

describe("parseInline", () => {
  it("splits bold from plain text and keeps the order", () => {
    expect(parseInline("a **b** c **d**")).toEqual([
      { text: "a ", bold: false },
      { text: "b", bold: true },
      { text: " c ", bold: false },
      { text: "d", bold: true },
    ]);
  });

  it("returns one plain part when there is no bold", () => {
    expect(parseInline("just text")).toEqual(plain("just text"));
    expect(parseInline("")).toEqual([]);
  });

  it("keeps stars that do not make a pair, as typed", () => {
    expect(parseInline("open **never closed")).toEqual(
      plain("open **never closed"),
    );
    expect(parseInline("empty **** pair")).toEqual(plain("empty **** pair"));
    expect(parseInline("2 * 3 * 4")).toEqual(plain("2 * 3 * 4"));
  });

  it("does not turn single stars or underscores into anything", () => {
    expect(parseInline("*one* and _two_")).toEqual(plain("*one* and _two_"));
  });
});

describe("parseBody: headings", () => {
  it("reads ## and ### as levels 2 and 3", () => {
    expect(parseBody("## Big\n\n### Small")).toEqual<Block[]>([
      { type: "heading", level: 2, text: "Big" },
      { type: "heading", level: 3, text: "Small" },
    ]);
  });

  it("leaves # and #### as ordinary text (the page title is the only h1)", () => {
    expect(parseBody("# Title")).toEqual<Block[]>([
      { type: "paragraph", inlines: plain("# Title") },
    ]);
    expect(parseBody("#### Deep")).toEqual<Block[]>([
      { type: "paragraph", inlines: plain("#### Deep") },
    ]);
  });

  it("needs a space and some text after the hashes", () => {
    expect(parseBody("##nospace")[0].type).toBe("paragraph");
    expect(parseBody("## ")[0]?.type ?? "empty").not.toBe("heading");
  });

  it("shows stars in a heading as typed: bold is for paragraphs, lists and cells", () => {
    expect(parseBody("## **Note** here")).toEqual<Block[]>([
      { type: "heading", level: 2, text: "**Note** here" },
    ]);
  });

  it("ends a paragraph that has no blank line before the heading", () => {
    expect(parseBody("text\n## Next")).toEqual<Block[]>([
      { type: "paragraph", inlines: plain("text") },
      { type: "heading", level: 2, text: "Next" },
    ]);
  });
});

describe("parseBody: paragraphs", () => {
  it("separates paragraphs by blank lines and joins hand-wrapped lines with a space", () => {
    expect(parseBody("one\ntwo\n\nthree")).toEqual<Block[]>([
      { type: "paragraph", inlines: plain("one two") },
      { type: "paragraph", inlines: plain("three") },
    ]);
  });

  it("accepts CRLF and lone CR line breaks like LF", () => {
    expect(parseBody("a\r\n\r\nb\rc")).toEqual(parseBody("a\n\nb\nc"));
    expect(parseBody("a\r\n\r\nb")).toHaveLength(2);
  });

  it("gives nothing for an empty or blank body", () => {
    expect(parseBody("")).toEqual([]);
    expect(parseBody(" \n\t\n  ")).toEqual([]);
  });

  it("applies bold inside a paragraph", () => {
    expect(parseBody("so **this** matters")).toEqual<Block[]>([
      {
        type: "paragraph",
        inlines: [
          { text: "so ", bold: false },
          { text: "this", bold: true },
          { text: " matters", bold: false },
        ],
      },
    ]);
  });
});

describe("parseBody: lists", () => {
  it("makes consecutive - lines one bullet list", () => {
    const [list] = parseBody("- a\n- **b** c\n- d");
    expect(list).toMatchObject({ type: "list", ordered: false });
    if (list.type !== "list") throw new Error("not a list");
    expect(list.items).toHaveLength(3);
    expect(list.items[1]).toEqual([
      { text: "b", bold: true },
      { text: " c", bold: false },
    ]);
  });

  it("makes consecutive 1. lines one numbered list whatever the numbers are", () => {
    const [list] = parseBody("1. first\n7. second\n12. third");
    expect(list).toMatchObject({ type: "list", ordered: true });
    if (list.type !== "list") throw new Error("not a list");
    expect(texts(list.items)).toEqual(["first", "second", "third"]);
  });

  it("starts a new list when the kind changes, and ends one at a blank line", () => {
    const blocks = parseBody("- a\n1. b\n\n- c");
    expect(blocks.map((b) => (b.type === "list" ? b.ordered : b.type))).toEqual(
      [false, true, false],
    );
  });

  it("lets a list start right after a paragraph line", () => {
    expect(parseBody("intro\n- a")).toEqual<Block[]>([
      { type: "paragraph", inlines: plain("intro") },
      { type: "list", ordered: false, items: [plain("a")] },
    ]);
  });

  it("allows more than one space after the marker", () => {
    expect(parseBody("-   wide\n2.   also")).toEqual<Block[]>([
      { type: "list", ordered: false, items: [plain("wide")] },
      { type: "list", ordered: true, items: [plain("also")] },
    ]);
    expect(parseBody("##    Spaced")).toEqual<Block[]>([
      { type: "heading", level: 2, text: "Spaced" },
    ]);
  });

  it("needs text after the marker, and a space after it", () => {
    expect(parseBody("-")[0].type).toBe("paragraph");
    expect(parseBody("-a")[0].type).toBe("paragraph");
    expect(parseBody("1.a")[0].type).toBe("paragraph");
    expect(parseBody("1234. x")[0].type).toBe("paragraph");
  });
});

describe("parseBody: tables", () => {
  const table =
    "| Phase | Weeks |\n| --- | --- |\n| Learn | 1 to 5 |\n| Test | 6 to 9 |";

  it("reads the header, skips the separator and keeps the rows", () => {
    const [block] = parseBody(table);
    expect(block.type).toBe("table");
    if (block.type !== "table") throw new Error("not a table");
    expect(texts(block.header)).toEqual(["Phase", "Weeks"]);
    expect(block.rows.map(texts)).toEqual([
      ["Learn", "1 to 5"],
      ["Test", "6 to 9"],
    ]);
  });

  it("accepts alignment colons, long dashes and no outer pipes on the separator", () => {
    for (const separator of ["|:---|---:|", "| :----: | ---- |", "---|---"]) {
      // A separator without its first pipe is not a table row at all.
      const blocks = parseBody(`| a | b |\n${separator}\n| 1 | 2 |`);
      expect(blocks[0].type).toBe(
        separator.startsWith("|") ? "table" : "paragraph",
      );
    }
  });

  it("pads a short row and cuts a long one to the header's width", () => {
    const [block] = parseBody("| a | b |\n| --- | --- |\n| 1 |\n| 1 | 2 | 3 |");
    if (block.type !== "table") throw new Error("not a table");
    expect(block.rows.map(texts)).toEqual([
      ["1", ""],
      ["1", "2"],
    ]);
  });

  it("applies bold inside cells", () => {
    const [block] = parseBody("| **h** |\n| --- |\n| **c** x |");
    if (block.type !== "table") throw new Error("not a table");
    expect(block.header[0]).toEqual([{ text: "h", bold: true }]);
    expect(block.rows[0][0]).toEqual([
      { text: "c", bold: true },
      { text: " x", bold: false },
    ]);
  });

  it("is a paragraph, as typed, when the separator row is missing", () => {
    expect(parseBody("| a | b |\n| 1 | 2 |")).toEqual<Block[]>([
      { type: "paragraph", inlines: plain("| a | b | | 1 | 2 |") },
    ]);
  });

  it("is a paragraph when the second row is not a separator of dashes", () => {
    expect(parseBody("| a |\n| -- |\n| 1 |")[0].type).toBe("paragraph");
  });

  const wide = (columns: number) => {
    const row = `|${"a|".repeat(columns)}`;
    const separator = `|${"---|".repeat(columns)}`;
    return `${row}\n${separator}\n${row}`;
  };

  it("allows the widest table and shows a wider one as typed", () => {
    expect(parseBody(wide(MAX_TABLE_COLUMNS))[0].type).toBe("table");
    expect(parseBody(wide(MAX_TABLE_COLUMNS + 1))[0].type).toBe("paragraph");
  });

  it("needs the separator to have as many cells as the header", () => {
    expect(parseBody("| a | b |\n| --- |\n| 1 | 2 |")[0].type).toBe(
      "paragraph",
    );
    expect(parseBody("| a |\n| --- | --- |\n| 1 |")[0].type).toBe("paragraph");
  });

  it("cannot be made to multiply: a header of thousands of cells with a one-cell separator and thousands of rows stays a few paragraphs", () => {
    // The shape that, before the width limit, built about 14,000 x 14,000 cells.
    const body = `${"|a".repeat(14_000)}|\n|---|\n${"|\n".repeat(14_000)}`;
    expect(body.length).toBeLessThanOrEqual(60_000);
    const blocks = parseBody(body);
    expect(blocks.some((block) => block.type === "table")).toBe(false);
    const cells = blocks.reduce(
      (sum, block) =>
        sum +
        (block.type === "table"
          ? block.header.length * (block.rows.length + 1)
          : 0),
      0,
    );
    expect(cells).toBe(0);
  });

  it("ends at the first line that does not start with a pipe", () => {
    const blocks = parseBody(`${table}\nafter the table`);
    expect(blocks.map((b) => b.type)).toEqual(["table", "paragraph"]);
  });

  it("can follow a paragraph line directly", () => {
    expect(parseBody(`intro\n${table}`).map((b) => b.type)).toEqual([
      "paragraph",
      "table",
    ]);
  });
});

describe("parseBody: nothing becomes markup", () => {
  // The parser only splits text; the page renders every part as a React text node.
  it.each([
    "<script>alert(1)</script>",
    "<img src=x onerror=alert(1)>",
    "[a link](https://example.test)",
    "![a picture](https://example.test/a.png)",
    "javascript:alert(1)",
  ])("keeps %j as the text typed", (line) => {
    expect(parseBody(line)).toEqual<Block[]>([
      { type: "paragraph", inlines: plain(line) },
    ]);
  });

  it("keeps markup-looking text inside a list item, a heading and a cell unchanged", () => {
    const [list, heading, table] = parseBody(
      "- <b>x</b>\n\n## <i>h</i>\n\n| <u>a</u> |\n| --- |\n| [l](u) |",
    );
    if (list.type !== "list" || table.type !== "table") {
      throw new Error("unexpected blocks");
    }
    expect(texts(list.items)).toEqual(["<b>x</b>"]);
    expect(heading).toMatchObject({ text: "<i>h</i>" });
    expect(texts(table.header)).toEqual(["<u>a</u>"]);
    expect(texts(table.rows[0])).toEqual(["[l](u)"]);
  });
});

describe("parseBody: a whole post", () => {
  it("reads headings, a list, a table and bold in order", () => {
    const blocks = parseBody(
      [
        "Opening **paragraph**.",
        "",
        "## Plan",
        "",
        "| Month | Focus |",
        "| --- | --- |",
        "| 1 | Basics |",
        "",
        "### Steps",
        "",
        "1. One",
        "2. Two",
        "",
        "- Last",
      ].join("\r\n"),
    );
    expect(blocks.map((b) => b.type)).toEqual([
      "paragraph",
      "heading",
      "table",
      "heading",
      "list",
      "list",
    ]);
  });
});
