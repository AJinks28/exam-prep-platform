import fs from "node:fs";
const docs = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const MAP = {
  terms: "Terms and Conditions",
  privacy: "Privacy Policy",
  "refund-policy": "Refund and Cancellation Policy",
  disclaimer: "Disclaimer",
  cookies: "Cookie Policy",
  copyright: "Copyright and Intellectual Property Rights Policy",
};
const pages = {};
const report = [];
for (const [slug, name] of Object.entries(MAP)) {
  const paras = docs[name];
  if (!paras) throw new Error("missing " + name);
  if (!paras[0].bold) throw new Error("no title: " + name);
  const intro = [];
  const blocks = [];
  let block = null;
  const push = (node) => {
    if (!block)
      throw new Error(
        `${name}: content before a heading: ${JSON.stringify(node).slice(0, 80)}`,
      );
    block.content.push(node);
  };
  for (const x of paras.slice(1)) {
    const text = x.text.replace(/\s+/g, " ").trim();
    if (x.style === "TABLEROW") {
      const cells = x.text.split(" | ").map((c) => c.trim());
      const last = block?.content.at(-1);
      if (last && "rows" in last) last.rows.push(cells);
      else push({ rows: [cells] });
    } else if (x.bold && /^\d+\.\s/.test(text)) {
      block = { heading: text, content: [] };
      blocks.push(block);
    } else if (!block) {
      intro.push(text);
    } else if (x.list) {
      const last = block.content.at(-1);
      if (last && "items" in last) last.items.push(text);
      else push({ items: [text] });
    } else if (x.bold && !/^(Email|Website|Phone)\b/.test(text)) {
      push({ sub: text });
    } else push({ p: text });
  }
  if (
    intro.length === 0 ||
    blocks.length === 0 ||
    blocks.some((b) => b.content.length === 0)
  )
    throw new Error("shape: " + name);
  pages[slug] = {
    documentTitle: paras[0].text.trim(),
    intro: intro[0],
    introMore: intro.slice(1),
    blocks,
  };
  const count = (k) =>
    blocks.reduce((n, b) => n + b.content.filter((c) => k in c).length, 0);
  report.push(
    `${slug}: ${blocks.length} sections, ${count("p")} paragraphs, ${count("items")} lists, ${count("sub")} sub-headings, ${count("rows")} tables, intro ${intro.length}`,
  );
  const src = paras
    .slice(1)
    .map((x) =>
      x.style === "TABLEROW"
        ? x.text.split(" | ").join("")
        : x.text.replace(/\s+/g, " ").trim(),
    )
    .join("")
    .replace(/\s/g, "");
  const out = [
    ...intro,
    ...blocks.flatMap((b) => [
      b.heading,
      ...b.content.flatMap((c) =>
        "p" in c
          ? [c.p]
          : "sub" in c
            ? [c.sub]
            : "items" in c
              ? c.items
              : c.rows.flat(),
      ),
    ]),
  ]
    .join("")
    .replace(/\s/g, "");
  if (src !== out) throw new Error("text lost in " + name);
}
const body = `// The client's own policy documents (item 10 of the revision list, DEC-85), received as
// six Word files on 2026-12-15 and converted by a script: every paragraph, list, table
// and heading of each file, in the file's order, with nothing added, removed or reworded.
// GENERATED: to change a policy, change the client's document and convert it again, so
// that this file and the document the client approved stay the same text.
//
// These are the client's statements, not ours: they were not checked against what the
// platform does. DEC-85 lists the ones that do not match the product today.

import type { LegalBlock } from "@/content/legal";

export type ClientPolicy = {
  // The title as the client's document writes it.
  documentTitle: string;
  intro: string;
  introMore: string[];
  blocks: LegalBlock[];
};

export const clientPolicies: Record<
  "terms" | "privacy" | "refund-policy" | "disclaimer" | "cookies" | "copyright",
  ClientPolicy
> = ${JSON.stringify(pages, null, 2)};
`;
fs.writeFileSync("src/content/legal-client.ts", body);
console.log(report.join("\n"));
