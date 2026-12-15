import fs from "node:fs";
import { randomUUID } from "node:crypto";
import { validateTable, normalizeName } from "./rows.bundle.mjs";
import { slugify } from "./catalog.bundle.mjs";
const [, , out, load] = process.argv;
const lines = fs
  .readFileSync(out + "/sheet1.jsonl", "utf8")
  .split("\n")
  .filter(Boolean)
  .map((l) => JSON.parse(l));
const byRow = new Map(lines.map(([n, r]) => [n, r]));
const maxRow = Math.max(...byRow.keys());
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
  const r = byRow.get(n) ?? {};
  table.push(
    Array.from({ length: 11 }, (_, i) => (r[i] != null ? String(r[i]) : "")),
  );
}

const existing = JSON.parse(
  fs.readFileSync(out + "/existing_chapters.json", "utf8"),
).rows;
const exSubjects = new Map();
const exChapters = new Map();
let maxSubjectOrder = 0;
for (const r of existing) {
  exSubjects.set(normalizeName(r.subject), {
    id: r.subject_id,
    name: r.subject,
  });
  exChapters.set(r.subject_id + "\u0000" + normalizeName(r.chapter), {
    id: r.chapter_id,
    order: r.display_order,
  });
  maxSubjectOrder = r.max_subject_order;
}

// Subjects and chapters in the order the file first names them.
const subjects = new Map();
const chapters = new Map();
for (const row of table.slice(1)) {
  const s = row[1].trim().replace(/\s+/g, " "),
    c = row[2].trim().replace(/\s+/g, " ");
  const sk = normalizeName(s);
  if (!subjects.has(sk)) {
    const ex = exSubjects.get(sk);
    subjects.set(sk, {
      id: ex?.id ?? randomUUID(),
      name: ex?.name ?? s,
      isNew: !ex,
      chapters: [],
    });
  }
  const subj = subjects.get(sk);
  const ck = sk + "\u0000" + normalizeName(c);
  if (!chapters.has(ck)) {
    const ex = exChapters.get(subj.id + "\u0000" + normalizeName(c));
    const ch = {
      id: ex?.id ?? randomUUID(),
      subjectId: subj.id,
      isNew: !ex,
      variants: new Map(),
      count: 0,
    };
    chapters.set(ck, ch);
    subj.chapters.push(ch);
  }
  const ch = chapters.get(ck);
  ch.variants.set(c, (ch.variants.get(c) ?? 0) + 1);
  ch.count++;
}
// One display name per chapter: not the all-capitals spelling, then the most used.
for (const ch of chapters.values()) {
  const v = [...ch.variants.entries()].sort(
    (a, b) =>
      Number(a[0] === a[0].toUpperCase()) -
        Number(b[0] === b[0].toUpperCase()) || b[1] - a[1],
  );
  ch.name = v[0][0];
}
const tooLong = new Set(
  [...chapters.values()].filter((c) => c.name.length > 100).map((c) => c.id),
);
const catalog = {
  subjects: [...subjects.values()],
  chapters: [...chapters.values()],
};
const stems = new Map();
for (const r of JSON.parse(
  fs.readFileSync(out + "/existing_stems.json", "utf8"),
).rows) {
  if (!stems.has(r.chapter_id)) stems.set(r.chapter_id, new Set());
  stems.get(r.chapter_id).add(normalizeName(r.stem));
}
const res = validateTable(table, catalog, stems);
if (res.headerError) throw new Error(res.headerError);

const held = []; // [row, id, subject, chapter, reason]
for (const i of res.issues) {
  const r = table[i.row - 1];
  held.push([i.row, r[0], r[1], r[2], `${i.column}: ${i.message}`]);
}
const ok = [];
for (const v of res.valid) {
  if (tooLong.has(v.chapterId)) {
    const r = table[v.row - 1];
    held.push([
      v.row,
      r[0],
      r[1],
      r[2],
      "chapter: the chapter name is longer than the 100 characters the app allows",
    ]);
  } else ok.push(v);
}
// Slugs and names must pass the app's own rules.
const slugs = new Set([
  "biostatistics-and-research-methodology",
  "physics",
  "mathematics",
  "general-knowledge",
]);
const q = (s) => "'" + s.replace(/'/g, "''") + "'";
let sql = "do $load$\nbegin\n";
let order = maxSubjectOrder;
let nNewS = 0,
  nNewC = 0;
const usedChapters = new Set(ok.map((v) => v.chapterId));
for (const s of catalog.subjects) {
  if (s.isNew) {
    const slug = slugify(s.name);
    if (!slug || slugs.has(slug) || s.name.length > 100)
      throw new Error("subject rule: " + s.name);
    slugs.add(slug);
    sql += `insert into public.subjects (id, name, slug, display_order) values (${q(s.id)}, ${q(s.name)}, ${q(slug)}, ${++order});\n`;
    nNewS++;
  }
  let co = Math.max(
    0,
    ...existing
      .filter((e) => e.subject_id === s.id)
      .map((e) => e.display_order),
  );
  for (const c of s.chapters) {
    if (!c.isNew || !usedChapters.has(c.id)) continue;
    sql += `insert into public.chapters (id, subject_id, name, display_order) values (${q(c.id)}, ${q(s.id)}, ${q(c.name)}, ${++co});\n`;
    nNewC++;
  }
}
sql +=
  "end\n$load$;\nselect count(*) as subjects, (select count(*) from public.chapters) as chapters from public.subjects;\n";
fs.writeFileSync(load + "/00_catalog.sql", sql);

// One import call per subject (the function's limit is 5,000 rows a call).
const TAG = "$pqrows$";
const bySubject = new Map();
for (const v of ok) {
  if (!bySubject.has(v.subjectId)) bySubject.set(v.subjectId, []);
  bySubject.get(v.subjectId).push(v);
}
let n = 0;
const manifest = [];
for (const s of catalog.subjects) {
  const rows = bySubject.get(s.id) ?? [];
  if (rows.length === 0) continue;
  if (rows.length > 5000) throw new Error("batch too big");
  const json = JSON.stringify(
    rows.map((v) => ({
      subject_id: v.subjectId,
      chapter_id: v.chapterId,
      stem: v.stem,
      options: v.options,
      difficulty: v.difficulty,
      status: v.status,
      correct_option: v.correct,
      explanation: v.explanation,
    })),
  );
  if (json.includes(TAG)) throw new Error("tag in data");
  const file = `${String(++n).padStart(2, "0")}_questions.sql`;
  fs.writeFileSync(
    `${load}/${file}`,
    `select public.admin_import_questions(${TAG}${json}${TAG}::jsonb, null) as imported;\n`,
  );
  manifest.push({ file, subject: s.name, subjectId: s.id, rows: rows.length });
}
fs.writeFileSync(load + "/manifest.json", JSON.stringify(manifest, null, 1));
const csv = (a) =>
  a.map((x) => '"' + String(x).replace(/"/g, '""') + '"').join(",");
held.sort((a, b) => a[0] - b[0]);
fs.writeFileSync(
  out + "/held_back.csv",
  [
    csv([
      "Row in file",
      "Question ID",
      "Subject",
      "Chapter Name",
      "Why it was not loaded",
    ]),
    ...held.map(csv),
  ].join("\n") + "\n",
);
const reasons = {};
for (const h of held) {
  const k = h[4]
    .replace(/row \d+/, "row N")
    .replace(/option [A-E]\./, "another option.");
  reasons[k] = (reasons[k] ?? 0) + 1;
}
console.log({
  rows: res.total,
  toLoad: ok.length,
  heldBack: held.length,
  newSubjects: nNewS,
  newChapters: nNewC,
  batches: manifest.length,
  biggest: Math.max(...manifest.map((m) => m.rows)),
});
console.log(reasons);
console.log(
  "statuses:",
  [...new Set(ok.map((v) => v.status))],
  "biostat:",
  manifest.find((m) => m.subject.startsWith("Biostat")),
);
