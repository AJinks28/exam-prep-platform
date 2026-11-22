// The body of a blog post (DEC-78): a small plain-text format, parsed into blocks that the
// page turns into React elements. Nothing here produces HTML, a link or an image, and every
// piece of text reaches the page as a React text node, so what an admin pastes cannot run.
// Text that is not one of the shapes below is kept exactly as typed.

export type Inline = { text: string; bold: boolean };

export type Block =
  | { type: "heading"; level: 2 | 3; text: string }
  | { type: "paragraph"; inlines: Inline[] }
  | { type: "list"; ordered: boolean; items: Inline[][] }
  | { type: "table"; header: Inline[][]; rows: Inline[][][] };

// **bold**, one or more characters between two pairs of stars on one line. A pair that
// does not close, or has nothing inside, stays as typed.
export function parseInline(text: string): Inline[] {
  const parts: Inline[] = [];
  let last = 0;
  for (const match of text.matchAll(/\*\*(.+?)\*\*/g)) {
    if (match.index > last) {
      parts.push({ text: text.slice(last, match.index), bold: false });
    }
    parts.push({ text: match[1], bold: true });
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last), bold: false });
  return parts;
}

// "## " and "### " only: the page title is the only h1, and "#### " is ordinary text.
const HEADING = /^(#{2,3})\s+(\S.*)$/;
const BULLET = /^-\s+(\S.*)$/;
const NUMBERED = /^\d{1,3}\.\s+(\S.*)$/;

function cellsOf(line: string): string[] {
  return line
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim());
}

function isSeparator(line: string): boolean {
  const cells = cellsOf(line);
  return cells.length > 0 && cells.every((cell) => /^:?-{3,}:?$/.test(cell));
}

// A table is wide enough for the client's (five columns); more than this is not a table, because
// every row is padded to the header's width: a header of thousands of cells with thousands of
// one-cell rows would multiply into hundreds of millions of cells from a body that is allowed.
export const MAX_TABLE_COLUMNS = 12;

// A table is a header row and a separator row with as many cells as the header; a "|" line
// without them, or one that is too wide, is a paragraph.
function startsTable(lines: string[], at: number): boolean {
  if (
    !lines[at].startsWith("|") ||
    at + 1 >= lines.length ||
    !lines[at + 1].startsWith("|")
  ) {
    return false;
  }
  const width = cellsOf(lines[at]).length;
  return (
    width <= MAX_TABLE_COLUMNS &&
    cellsOf(lines[at + 1]).length === width &&
    isSeparator(lines[at + 1])
  );
}

function startsBlock(lines: string[], at: number): boolean {
  const line = lines[at];
  return (
    HEADING.test(line) ||
    BULLET.test(line) ||
    NUMBERED.test(line) ||
    startsTable(lines, at)
  );
}

export function parseBody(body: string): Block[] {
  // A textarea posts line breaks as CRLF.
  const lines = body
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.trim());
  const blocks: Block[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    if (line === "") {
      i += 1;
      continue;
    }

    const heading = HEADING.exec(line);
    if (heading) {
      blocks.push({
        type: "heading",
        level: heading[1].length === 2 ? 2 : 3,
        text: heading[2],
      });
      i += 1;
      continue;
    }

    if (startsTable(lines, i)) {
      const header = cellsOf(line);
      const rows: Inline[][][] = [];
      i += 2;
      while (i < lines.length && lines[i].startsWith("|")) {
        const cells = cellsOf(lines[i]);
        // The header decides the width: a short row is padded, a long one cut.
        rows.push(header.map((_, column) => parseInline(cells[column] ?? "")));
        i += 1;
      }
      blocks.push({
        type: "table",
        header: header.map(parseInline),
        rows,
      });
      continue;
    }

    const bullet = BULLET.test(line);
    if (bullet || NUMBERED.test(line)) {
      const marker = bullet ? BULLET : NUMBERED;
      const items: Inline[][] = [];
      while (i < lines.length) {
        const item = marker.exec(lines[i]);
        if (!item) break;
        items.push(parseInline(item[1]));
        i += 1;
      }
      blocks.push({ type: "list", ordered: !bullet, items });
      continue;
    }

    // A paragraph runs until a blank line or the start of another block; its line
    // breaks are spaces, so text wrapped by hand reads as one paragraph.
    const text: string[] = [];
    while (i < lines.length && lines[i] !== "") {
      if (text.length > 0 && startsBlock(lines, i)) break;
      text.push(lines[i]);
      i += 1;
    }
    blocks.push({ type: "paragraph", inlines: parseInline(text.join(" ")) });
  }

  return blocks;
}
