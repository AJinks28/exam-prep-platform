// Copies the content (not the people) of one Supabase project into SQL files for another:
// subjects, chapters, questions with their answer keys, the admin's tests, the active plans
// and the blog posts. Written for D1 of docs/RELEASE_2_PLAN.md (the live database moves to
// Mumbai).
//
// Never copied: users, profiles, attempts, bookmarks, reports, payments, subscriptions,
// device sessions, exports; a student's own test; the demo script's tests ("Demo: ") and
// questions ("[Demo] "), which scripts/demo-accounts.mjs makes again. The author columns
// (created_by) are emptied, because the people they name do not exist in the target.
//
// Why SQL files and not the API: the migrations take direct writes on these tables away
// from every API role, the service role included (content goes in through the database's
// own functions or as the owner). The files run as the owner through the CLI, like the
// other content-load scripts.
//
// 1. Read the source (.env.local's project) and write the files:
//      node --env-file=.env.local scripts/content-load/copy-between-projects.mjs
// 2. From a folder linked to the TARGET project (check: npx supabase projects list, and
//    the folder's supabase/.temp/project-ref), run every file in order:
//      for f in <repo>/scripts/content-load/load/copy/*.sql; do
//        npx supabase db query --linked -f "$f" || break; done
// Each statement inserts with "on conflict do nothing", so a repeated run adds nothing.
// Prints counts only.

import { createClient } from "@supabase/supabase-js";
import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";

const sourceUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
if (!sourceUrl || !process.env.SUPABASE_SECRET_KEY)
  throw new Error("The source variables are missing (.env.local).");
const source = createClient(sourceUrl, process.env.SUPABASE_SECRET_KEY, {
  auth: { persistSession: false },
});
console.log(`Source: ${new URL(sourceUrl).hostname.split(".")[0]}`);

const PAGE = 1000;
const ROWS_PER_FILE = 1000;
const outDir = new URL("./load/copy/", import.meta.url).pathname;

// Every row of a table, in pages (the API returns at most 1,000 rows a request).
async function readAll(table, filter = (q) => q, key = "id") {
  const rows = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await filter(source.from(table).select("*"))
      .order(key)
      .range(from, from + PAGE - 1);
    if (error) throw new Error(`reading ${table}: ${error.message}`);
    rows.push(...data);
    if (data.length < PAGE) return rows;
  }
}

const noAuthor = (row) =>
  "created_by" in row ? { ...row, created_by: null } : row;

const subjects = await readAll("subjects");
const chapters = await readAll("chapters");
const questions = (
  await readAll("questions", (q) => q.not("stem", "like", "[Demo] %"))
).map(noAuthor);
const questionIds = new Set(questions.map((q) => q.id));
const solutions = (
  await readAll("question_solutions", (q) => q, "question_id")
).filter((s) => questionIds.has(s.question_id));
const tests = (
  await readAll("tests", (q) =>
    q.is("owner_id", null).not("title", "like", "Demo: %"),
  )
).map(noAuthor);
const plans = await readAll("plans", (q) => q.eq("is_active", true));
const posts = (await readAll("blog_posts")).map(noAuthor);

// In the order the foreign keys need.
const plan = [
  ["subjects", subjects],
  ["chapters", chapters],
  ["questions", questions],
  ["question_solutions", solutions],
  ["tests", tests],
  ["plans", plans],
  ["blog_posts", posts],
];

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });
let fileNo = 0;
for (const [table, rows] of plan) {
  for (let i = 0; i < rows.length; i += ROWS_PER_FILE) {
    const json = JSON.stringify(rows.slice(i, i + ROWS_PER_FILE));
    // A dollar-quote tag that cannot occur in the content.
    let tag;
    do tag = `copy_${randomBytes(6).toString("hex")}`;
    while (json.includes(tag));
    const sql =
      `insert into public.${table}\n` +
      `select * from jsonb_populate_recordset(null::public.${table}, $${tag}$${json}$${tag}$::jsonb)\n` +
      `on conflict do nothing;\n`;
    fileNo += 1;
    const name = `${String(fileNo).padStart(3, "0")}_${table}.sql`;
    writeFileSync(outDir + name, sql);
  }
  console.log(`${table}: ${rows.length} rows`);
}
console.log(
  `free chapters: ${chapters.filter((c) => c.is_free).length}; questions without a key: ${questions.length - solutions.length}`,
);
console.log(`${readdirSync(outDir).length} files in ${outDir}`);
