import fs from "node:fs";
import { randomUUID } from "node:crypto";
import { validateTable, normalizeName } from "./rows.bundle.mjs";
const [, , out, load] = process.argv;
const SHORT = {
  "Use of Microbes in Industry. Production of Enzymes - General Consideration, Amylase, Catalase, Peroxidase, Lipase, Protease, Penicillinase":
    "Use of Microbes in Industry: Production of Enzymes",
  "Application of rDNA Technology and Genetic Engineering in Production of Interferon, Hepatitis B Vaccine and Insulin":
    "rDNA Technology in Production of Interferon, Hepatitis B Vaccine and Insulin",
  "General Method of the Preparation of Bacterial Vaccines, Toxoids, Viral Vaccines, Antitoxins, Serum Immune Blood Derivatives and Other Products Relative to Immunity":
    "Preparation of Vaccines, Toxoids, Antitoxins and Serum Immune Blood Derivatives",
  "Fermentation Methods and General Requirements, Study of Media, Equipments, Sterilization Methods, Aeration Process, Stirring":
    "Fermentation Methods and General Requirements",
  "Blood Products: Collection, Processing and Storage of Whole Human Blood, Dried Human Plasma, Plasma Substitutes":
    "Blood Products: Whole Human Blood, Dried Human Plasma and Plasma Substitutes",
  "General Introduction, Composition, Chemistry & Chemical Classes, Biosources, Therapeutic uses and Commercial Application of Secondary Metabolites":
    "Secondary Metabolites: Introduction, Chemistry, Biosources, Uses and Applications",
};
const db = JSON.parse(fs.readFileSync(out + "/two_subjects.json", "utf8")).rows;
const subj = new Map();
for (const r of db) {
  const s = subj.get(r.subject) ?? {
    id: r.subject_id,
    name: r.subject,
    max: 0,
    names: new Set(),
  };
  s.max = Math.max(s.max, r.display_order);
  s.names.add(normalizeName(r.chapter));
  subj.set(r.subject, s);
}
const lines = fs
  .readFileSync(out + "/sheet1.jsonl", "utf8")
  .split("\n")
  .filter(Boolean)
  .map((l) => JSON.parse(l));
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
const chapters = new Map();
for (const [, r] of lines.slice(1)) {
  const long = String(r[2] ?? "")
    .trim()
    .replace(/\s+/g, " ");
  const short = SHORT[long];
  if (!short) continue;
  const s = subj.get(String(r[1]).trim());
  if (!s) throw new Error("subject " + r[1]);
  if (short.length > 100 || s.names.has(normalizeName(short)))
    throw new Error("name rule: " + short);
  if (!chapters.has(short))
    chapters.set(short, {
      id: randomUUID(),
      subjectId: s.id,
      name: short,
      order: ++s.max,
    });
  const row = Array.from({ length: 11 }, (_, i) =>
    r[i] != null ? String(r[i]) : "",
  );
  row[2] = short;
  table.push(row);
}
if (chapters.size !== 6)
  throw new Error("expected 6 chapters, got " + chapters.size);
const res = validateTable(
  table,
  { subjects: [...subj.values()], chapters: [...chapters.values()] },
  new Map(),
);
const q = (s) => "'" + s.replace(/'/g, "''") + "'";
const TAG = "$pqrows$";
const json = JSON.stringify(
  res.valid.map((v) => ({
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
if (json.includes(TAG)) throw new Error("tag");
let sql = "do $load$\ndeclare n integer;\nbegin\n";
for (const c of chapters.values())
  sql += `insert into public.chapters (id, subject_id, name, display_order) values (${q(c.id)}, ${q(c.subjectId)}, ${q(c.name)}, ${c.order});\n`;
sql += `n := public.admin_import_questions(${TAG}${json}${TAG}::jsonb, null);\nif n <> ${res.valid.length} then raise exception 'imported % rows', n; end if;\nend\n$load$;\nselect count(*) as questions, (select count(*) from public.chapters) as chapters from public.questions;\n`;
fs.writeFileSync(load + "/41_long_chapters.sql", sql);
console.log({
  rows: res.total,
  valid: res.valid.length,
  invalid: res.invalidRows,
  issues: res.issues
    .map((i) => i.message.replace(/row \d+/, "row N"))
    .reduce((a, m) => ((a[m] = (a[m] || 0) + 1), a), {}),
});
for (const c of chapters.values()) console.log(c.name.length, c.name);
