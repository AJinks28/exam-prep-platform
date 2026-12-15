import fs from "node:fs";
import { validateTable, normalizeName } from "./rows.bundle.mjs";
import { randomUUID } from "node:crypto";
const [, , src, outdir] = process.argv;
const lines = fs
  .readFileSync(src, "utf8")
  .split("\n")
  .filter(Boolean)
  .map((l) => JSON.parse(l));
const width = 11;
const byRow = new Map(lines.map(([n, r]) => [n, r]));
const maxRow = Math.max(...byRow.keys());
const cell = (r, i) => (r && r[i] != null ? String(r[i]) : "");
// Source headers -> template headers (the DEC-57 conversion): rename only.
const header = [
  "question id",
  "subject",
  "chapter",
  "question",
  "option_a",
  "option_b",
  "option_c",
  "option_d",
  "correct_option",
  "explanation",
  "difficulty",
];
const table = [header];
for (let n = 2; n <= maxRow; n++) {
  const r = byRow.get(n);
  table.push(Array.from({ length: width }, (_, i) => cell(r, i)));
}
// Catalog built from the file itself (subjects and chapters are created first).
const subjects = new Map();
const chapters = new Map();
for (const row of table.slice(1)) {
  const s = row[1].trim(),
    c = row[2].trim();
  if (!s || !c) continue;
  const sk = normalizeName(s);
  if (!subjects.has(sk)) {
    subjects.set(sk, { id: randomUUID(), name: s, variants: new Set() });
  }
  subjects.get(sk).variants.add(s);
  const ck = sk + "\u0000" + normalizeName(c);
  if (!chapters.has(ck)) {
    chapters.set(ck, {
      id: randomUUID(),
      subjectId: subjects.get(sk).id,
      name: c,
      variants: new Set(),
      count: 0,
    });
  }
  chapters.get(ck).variants.add(c);
  chapters.get(ck).count++;
}
const catalog = {
  subjects: [...subjects.values()],
  chapters: [...chapters.values()],
};
const res = validateTable(table, catalog, new Map());
console.log(
  JSON.stringify(
    {
      headerError: res.headerError,
      ignored: res.ignoredColumns,
      total: res.total,
      valid: res.valid.length,
      invalidRows: res.invalidRows,
      issues: res.issues.length,
      subjects: subjects.size,
      chapters: chapters.size,
    },
    null,
    1,
  ),
);
const byMsg = {};
for (const i of res.issues) {
  const k = `${i.column}: ${i.message.replace(/row \d+/, "row N").replace(/option [A-E]\./, "option X.")}`;
  byMsg[k] = (byMsg[k] || 0) + 1;
}
console.log(byMsg);
console.log(
  "name variants:",
  [...subjects.values(), ...chapters.values()]
    .filter((x) => x.variants.size > 1)
    .map((x) => [...x.variants]),
);
const chs = [...chapters.values()];
console.log(
  "chapters per subject min/max:",
  Math.min(
    ...catalog.subjects.map(
      (s) => chs.filter((c) => c.subjectId === s.id).length,
    ),
  ),
  Math.max(
    ...catalog.subjects.map(
      (s) => chs.filter((c) => c.subjectId === s.id).length,
    ),
  ),
);
console.log(
  "questions per chapter min/max:",
  Math.min(...chs.map((c) => c.count)),
  Math.max(...chs.map((c) => c.count)),
);
console.log(
  "longest chapter name:",
  Math.max(...chs.map((c) => c.name.length)),
  "longest subject:",
  Math.max(...catalog.subjects.map((s) => s.name.length)),
);
const len = (i) => Math.max(...table.slice(1).map((r) => r[i].length));
console.log(
  "max lengths stem/optA-D/expl:",
  len(3),
  len(4),
  len(5),
  len(6),
  len(7),
  len(9),
);
const ids = table.slice(1).map((r) => r[0]);
console.log(
  "ids unique:",
  new Set(ids).size === ids.length,
  "blank rows:",
  table.slice(1).filter((r) => r.every((c) => c.trim() === "")).length,
);
const ans = {};
const diff = {};
for (const r of table.slice(1)) {
  ans[r[8]] = (ans[r[8]] || 0) + 1;
  diff[r[10]] = (diff[r[10]] || 0) + 1;
}
console.log(ans, diff);
fs.writeFileSync(outdir + "/issues.json", JSON.stringify(res.issues, null, 1));
fs.writeFileSync(
  outdir + "/catalog.json",
  JSON.stringify(
    {
      subjects: catalog.subjects.map((s) => ({
        name: s.name,
        chapters: chs
          .filter((c) => c.subjectId === s.id)
          .map((c) => ({ name: c.name, count: c.count })),
      })),
    },
    null,
    1,
  ),
);
const odd = table
  .slice(1)
  .filter((r) =>
    /[<>]|https?:|\$\$|\\\(|_x[0-9A-F]{4}_/.test(r.join(" ")),
  ).length;
console.log("rows with <, >, urls, latex or xml escapes:", odd);
