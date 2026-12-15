import fs from "node:fs";
import { randomUUID } from "node:crypto";
import { questionSchema } from "./b2/validation/questions.js";
import { normalizeName } from "./b2/import/rows.js";
const [, , src, out, subjFile] = process.argv;
const rows = JSON.parse(fs.readFileSync(src, "utf8"));
const subj = JSON.parse(fs.readFileSync(subjFile, "utf8")).rows[0];
if (!subj?.subject_id) throw new Error("no previous-year subject");
const NO = "00000000-0000-4000-8000-000000000000";
const labels = [...new Set(rows.map((r) => r.year))].sort((a, b) =>
  a.localeCompare(b, "en", { numeric: true }),
);
const held = [];
const ok = [];
const papers = [];
let order = Number(subj.max_order);
for (const label of labels) {
  const chapterId = randomUUID();
  const seen = new Set();
  let position = 0;
  let n = 0;
  for (const r of rows.filter((x) => x.year === label)) {
    position++;
    const res = questionSchema.safeParse({
      subjectId: NO,
      chapterId: NO,
      stem: r.Question ?? "",
      optionA: r["Option A"] ?? "",
      optionB: r["Option B"] ?? "",
      optionC: r["Option C"] ?? "",
      optionD: r["Option D"] ?? "",
      optionE: "",
      correct: String(r["Correct Option"] ?? "")
        .trim()
        .toUpperCase(),
      explanation: r.Explanation ?? "",
      difficulty: "medium",
      status: "published",
    });
    let why = res.success
      ? null
      : res.error.issues
          .map((i) => `${String(i.path[0])}: ${i.message}`)
          .join("; ");
    if (!why) {
      const k = normalizeName(res.data.stem);
      if (seen.has(k))
        why = "question: the same question appears earlier in this paper";
      else seen.add(k);
    }
    if (why) {
      held.push([
        label,
        r["Question No"] ?? "",
        position,
        why,
        (r.Question ?? "").slice(0, 120),
      ]);
      continue;
    }
    ok.push({
      subject_id: subj.subject_id,
      chapter_id: chapterId,
      stem: res.data.stem,
      options: res.data.options,
      status: "published",
      correct_option: res.data.correct,
      explanation: res.data.explanation,
      paper_position: position,
    });
    n++;
  }
  papers.push({
    label,
    chapterId,
    testId: randomUUID(),
    n,
    minutes: Math.ceil((n * 180) / 125),
    order: ++order,
  });
}
const q = (s) => "'" + String(s).replace(/'/g, "''") + "'";
const TAG = "$pyrows$";
const json = JSON.stringify(ok);
if (json.includes(TAG)) throw new Error("tag");
let sql = "do $load$\ndeclare n integer;\nbegin\n";
for (const p of papers)
  sql += `insert into public.chapters (id, subject_id, name, display_order) values (${q(p.chapterId)}, ${q(subj.subject_id)}, ${q("GPAT " + p.label)}, ${p.order});\n`;
sql += `n := public.admin_import_questions(${TAG}${json}${TAG}::jsonb, null);\nif n <> ${ok.length} then raise exception 'imported % rows', n; end if;\n`;
for (const p of papers)
  sql += `insert into public.tests (id, title, description, test_type, subject_id, chapter_id, duration_minutes, question_count, is_published) values (${q(p.testId)}, ${q("GPAT " + p.label)}, ${q(`The GPAT ${p.label} paper: ${p.n} questions in the paper's order.`)}, 'chapter', ${q(subj.subject_id)}, ${q(p.chapterId)}, ${p.minutes}, ${p.n}, true);\n`;
sql +=
  "end\n$load$;\nselect (select count(*) from public.questions q join public.subjects s on s.id = q.subject_id where s.is_previous_year) as paper_questions, (select count(*) from public.tests t join public.subjects s on s.id = t.subject_id where s.is_previous_year and t.is_published) as papers;\n";
fs.writeFileSync(out + "/51_previous_year_2022_2026.sql", sql);
const csv = (a) =>
  a.map((x) => '"' + String(x).replace(/"/g, '""') + '"').join(",");
fs.writeFileSync(
  out + "/pyq2_held.csv",
  [
    csv([
      "Paper",
      "Question No",
      "Row in paper",
      "Why it was not loaded",
      "Question (start)",
    ]),
    ...held.map(csv),
  ].join("\n") + "\n",
);
console.log({ rows: rows.length, toLoad: ok.length, held: held.length });
console.log(held.map((h) => h.slice(0, 4).join(" | ")).join("\n"));
console.log(
  papers.map((p) => `${p.label}: ${p.n}q / ${p.minutes}m`).join("   "),
);
