# Content-load scripts

The one-off scripts that loaded the client's content into the development project in December 2026 (DEC-79, DEC-81, DEC-85, DEC-87). They are kept so the same load can be repeated for the production project. They were written quickly, for one run each: read a script before running it, and expect to adjust file paths.

**They never touch the database themselves.** Each one reads the client's files and writes `.sql` files; you then run those with `npx supabase db query --linked -f <file>` against the project the folder is linked to. Check which project that is first (`npx supabase projects list`), and for production work from a separate clone of the repository (see `docs/DEPLOYMENT.md`).

**The client's files are not in the repository** (the question bank, the papers, the policy documents). Keep your own copy of them: without them nothing here can run.

## Before any script: bundle the app's own validators

The scripts check every row with the application's own rules, so they import bundles built from `src/`. From the repository root:

```bash
npx esbuild src/lib/import/rows.ts --bundle --platform=node --format=esm --alias:@=./src --outfile=scripts/content-load/rows.bundle.mjs
npx esbuild src/lib/admin/catalog.ts --bundle --platform=node --format=esm --alias:@=./src --outfile=scripts/content-load/catalog.bundle.mjs
npx esbuild src/lib/validation/questions.ts src/lib/import/rows.ts src/lib/admin/catalog.ts --bundle --platform=node --format=esm --alias:@=./src --outdir=scripts/content-load/b2
```

The bundles and everything the scripts write are ignored by git (`.gitignore` in this folder).

## 1. The master question bank (one workbook, about 38,000 rows)

| Step | Command | What it does |
|---|---|---|
| Read the workbook | `python3 -I dump.py <bank.xlsx> out/` | Writes each sheet as JSON lines (`out/sheet1.jsonl` is the questions) |
| Look before loading | `node validate.mjs out/sheet1.jsonl out/` | Counts valid and refused rows, by reason; lists chapter names that differ only by capitals |
| Read what is already stored | two `supabase db query` calls, saved as `out/existing_chapters.json` and `out/existing_stems.json` (the queries are in DEC-79's account in `docs/PROJECT_APPROACH.md`; for an empty production project both are empty lists `{"rows":[]}`) | So that existing subjects are reused and stored questions are not loaded twice |
| Build the load | `node build.mjs out/ load/` | Writes `load/00_catalog.sql` (subjects and chapters) and one `NN_questions.sql` per subject, plus `out/held_back.csv` |
| Run it | `00_catalog.sql` first, then each `NN_questions.sql` in order | Each questions file is one call of `admin_import_questions`; a repeated run is refused, not doubled |
| The six long chapter names | `node long.mjs out/ load/` then run `load/41_long_chapters.sql` | Chapter names over 100 characters, shortened (the short names are in the script) |

## 2. The previous year papers (one workbook per paper)

| Step | Command |
|---|---|
| Read the workbooks | `python3 -I pyq.py <folder of xlsx> out/pyq.json` (the paper's label is taken from the file name; `pyq2.py` is the variant that keeps "2023 Shift I") |
| First load, when the previous-year subject does not exist | `node pyload.mjs out/pyq.json load/ <highest subject display_order>` then run `load/50_previous_year.sql` |
| Adding papers later | save the subject's id and highest chapter order as `out/py_subject.json`, then `node pyload2.mjs out/pyq2.json load/ out/py_subject.json` and run the file it writes |

Each paper becomes a chapter of the one previous-year subject and a published chapter test on it; a question's place in its paper is its row number. Rows the app's rules refuse are listed in a CSV and left out.

## 3. The policy pages (six Word documents)

```bash
python3 -I docx.py <folder of docx> out/policies.json
node legalgen.mjs out/policies.json        # rewrites src/content/legal-client.ts
```

The script stops if any text of a document is missing from its output. Never edit `src/content/legal-client.ts` by hand.

## Not here

- The blog posts: `supabase/seed-blogs.sql`.
- The plans: the insert in `docs/DEPLOYMENT.md`, section 1.
- Marking chapters and papers free: the admin console (a subject's page), or one `update public.chapters set is_free = true where ...`.
- The two demo "friends" for the referral page were made by a throwaway script that is not kept.
