# Guide and prompts for a new AI session on PharmQuest

For the owner, to hand to a fresh AI coding session (Claude Code or similar) that has never seen this project. Written 16 December 2026. Part 1 is what to tell it first. Part 2 is prompts to paste, one per job. Part 3 is what it must never do. Part 4 is the traps this project has already hit, so it does not hit them again.

The AI has no memory of the earlier work. Everything it knows comes from the repository, so the prompts below point it at files instead of explaining the project in the chat.

## Part 1. The first message of any session

Paste this as the very first message. It makes the session read the rules and check the ground before it touches anything.

```text
You are picking up an existing project, PharmQuest, a GPAT exam-preparation platform
(Next.js 16, Supabase, Razorpay). You have not seen it before.

Before doing anything else:
1. Read CLAUDE.md, then docs/PROJECT_APPROACH.md sections 0, 1 and 3, then
   docs/SESSION_HANDOFF.md. Then skim docs/kt/architecture.html and
   docs/kt/next-steps.html.
2. Run the "First ten minutes" checks in docs/SESSION_HANDOFF.md section 2 and tell me
   the result of each as a table. Do not fix anything yet.
3. Tell me in five lines: what state the project is in, what the next unblocked task
   is, and anything in the checks that does not match the docs.

Rules that override everything: never use the gh CLI in this repo; never open, print
or commit .env files; never push, merge, deploy or run a destructive command unless I
ask in this conversation; database changes only as new migration files; ask before
adding a library. Do not start any work until I answer your summary.
```

What a good answer looks like: a table of checks (git identity is the owner's address, CLAUDE.md, Node 22 or newer, 32 migrations local and remote, typecheck, lint, format, 767 unit tests, build), a short state summary, and a question. If it starts editing files, stop it.

If the migration list times out, the development database is paused: restore it from the Supabase dashboard (the AI cannot).

## Part 2. Prompts for the jobs that are left

Use one prompt per session where you can. Each says what "done" means, because an AI will otherwise stop at "it compiles".

### 2.1 Run the whole browser suite and report

```text
Run the whole browser test suite once against the development database, without the
webhook spec: npm run test:e2e -- --grep-invert webhook. Check uptime first (a load
average above 8 means wait). It takes about 30 minutes; run it in the background and
do not start anything else that uses the database or port 3000 meanwhile.

When it finishes, give me: passed, failed, did not run; and for each failure the spec,
the test name, the first error line, and whether rerunning that spec alone passes.
Do not change any code or test to make a failure pass until I have seen the list.
Record the result in docs/QA_CHECKLIST.md.
```

### 2.2 An independent review of the last branch

Use a brand-new session for this. Its value is that it has no memory of writing the code.

```text
Act as an independent reviewer. You did not write this code. Review the changes that
feat/revision-round-final made on top of the commit before it (use git log and git
diff against the merge base with main, or the merged range if it is already merged).

Read docs/PROJECT_APPROACH.md decisions DEC-79 to DEC-88 first: they say what each
change was meant to do. Then review in three passes and report each separately:
1. Security: every new or changed SQL function, policy and grant in
   supabase/migrations/ from migration 24 on. Can a student read or change what they
   should not? Can a student without a plan reach paid content? Can one student see
   another's data? Check the server actions that call them.
2. Correctness: logic errors, races, wrong edge cases, places where the page and the
   database disagree.
3. Delivery: things a user will hit. Broken flows, misleading text, pages that break
   with long content or many rows.

For each finding give: severity, file and line, a concrete way to trigger it, and a
suggested fix. Verify a finding by reading the code or running a query before you
report it; mark anything you could not verify as unverified. Do not fix anything.
```

### 2.3 Set up production (when the accounts exist)

```text
We are setting up production. Read docs/DEPLOYMENT.md, docs/ACCESS_AND_ACCOUNTS.md and
docs/SECURITY_REVIEW.md section 7 first.

Work from a separate clone of the repository, not this folder: this folder is linked
to the development database, and the tests create and delete users in whatever
project the folder is linked to. Never run npm run test:rls or the browser suite
against production.

Take me through section 1 of the runbook one step at a time. Before each step that
changes the production project, tell me exactly what it will do and wait for my "go".
After the migrations, show me the migration list (32, local and remote the same).
Stop and ask if anything in the runbook does not match what you see.
```

### 2.4 Load the content into production

```text
Load the client's content into the production database using the scripts in
scripts/content-load/. Read its README.md first, and DEC-79, DEC-81 and DEC-87 in
docs/PROJECT_APPROACH.md for what the result should be.

The client's files are at: <path to the question bank workbook>, <path to the folder
of papers>. Confirm which Supabase project this folder is linked to before running
anything, and show me.

Expected result, to check against: 38,119 questions from the bank in 40 subjects;
40 previous year papers with 3,476 questions; 41 subjects and 823 chapters in all;
every question has an answer key; no paper's question_count differs from its
published questions. Then the three plans (docs/DEPLOYMENT.md), the blog posts
(supabase/seed-blogs.sql), and mark the five newest papers free. Report the counts
you got next to the counts expected, and list anything refused.
```

### 2.5 Deploy to Hostinger

```text
Help me deploy to Hostinger's managed Node.js hosting. Read docs/DEPLOYMENT.md section
2 (including the Hostinger paragraph) and DEC-88 first.

Facts already established: the build command is npm run build -- --webpack; Hostinger
sets standalone output itself; attach only one of pharmquest.in and www and redirect
the other; leave the three Razorpay variables empty for now. You cannot reach
Hostinger: give me the exact values to enter in its panel, in order, and tell me what
I should see after each step.

After it is up, take me through the smoke test in section 3 and these three checks,
one at a time, and record each result in docs/QA_CHECKLIST.md: (1) a 5 MB question
upload in the admin console; (2) the two-network sign-in check; (3) start a test,
leave the site idle until the app is stopped, come back: is the test still running
with its answers?
```

### 2.6 Razorpay, when the account details arrive

```text
The client's Razorpay account is ready. Read docs/RAZORPAY_SETUP.md and take me
through it one section at a time. I will do the dashboard steps; you tell me exactly
what to click and what to copy where. Never ask me to paste a key into this chat.
Stay in test mode until a test payment and a test UPI payment have both activated a
plan and the webhook delivery shows success. Then, and only when I say so, live mode.
```

### 2.7 A new feature or a change

```text
I want to change: <one sentence>.

Before writing code: read the parts of docs/PROJECT_APPROACH.md that cover this area,
find the code, and tell me (a) how it works today, (b) the smallest change that does
what I asked, (c) whether it needs a migration, (d) what you are unsure about. Wait
for my answer.

Then follow the project's process (docs/SESSION_HANDOFF.md section 4): tests for the
pure logic first; a migration only as a new file; npm run test:rls after any
migration, and add checks for the new rule; check new rules by running a deliberately
wrong version and seeing the proof fail; a browser spec for what a user does; a DEC
entry for each decision; update section 1 of the approach doc and the QA checklist.
All of typecheck, lint, format:check, test and build must pass. Commit on a feature
branch. Do not push.
```

### 2.8 Something is broken

```text
Something is wrong: <what I did, what I expected, what happened, the exact message>.

Do not guess. Reproduce it first, then read the code and the database state to find
the cause. Tell me what you verified and how, then the cause, then the smallest fix.
If you cannot reproduce it, say so and say what you would need. Do not change
anything until I agree with the diagnosis.
```

### 2.9 The ideas already sketched

Each is a small, separate job. Use prompt 2.7 with one of these as the one sentence.

- Show, on the admin Referrals page, which plan each referred student bought and the cashback owed (₹49 for 6 Months, ₹99 for 12 Months).
- Build the "50 questions for ₹1" offer the homepage advertises: a ₹1 plan that can be bought once (`plans.one_per_student` already exists) and an allowance of 50 questions.
- Add a CAPTCHA to sign-up and password reset (OQ-28).
- Move the abuse-limit counters from the server's memory to the database, so a restart does not reset them.
- An admin screen to add a previous year paper from a file.

## Part 3. What the AI must never do

These are in `CLAUDE.md` too. Repeat them if a session drifts.

| Never | Why |
|---|---|
| Use the GitHub CLI (`gh`), or log it in or switch its account | On the original machine it was signed in to a different identity than this repository's. Pull requests are opened and merged in the browser by the owner. |
| Open, print, log or commit `.env` files or any key | Secrets. Scripts load them with `node --env-file=.env.local`, which does not show them. |
| Push, force-push, merge to main, deploy, or run `rm -rf`, `git reset --hard`, or anything that drops data, without being asked in that conversation | Hard to undo. |
| Edit a migration that has been applied | The databases would no longer match the files. Fix forward with a new migration. |
| Run `npm run test:rls` or the browser suite against production | They create and delete real users and rows. |
| Edit `src/content/legal-client.ts` by hand | It is generated from the client's documents; regenerate it. |
| Add a library, a page, a table or an environment variable without asking | Scope is fixed by section 3 of the approach doc. |
| Change the git identity, the remote, or global git config | Commits use the owner's own identity (their laptop, since 2026-12-17). If the email is anyone else's, stop and tell the owner. |
| Report something as verified when it was only read, or as done when checks did not run | The project's records are trusted because they say plainly what was not checked. Keep that. |

## Part 4. Traps already hit

Each of these cost real time once. Tell a new session about the ones near its task.

**Database**
- An error code that starts with `PT` is read by the API layer as an HTTP status, so the app receives a broken answer. `PT001` did this. Use other prefixes (`PY001`, `OT001` are in use).
- Check the plan **before** writing anything in a function. Migration 31 checked after an insert, and a different error came back; migration 32 fixed it.
- Two runs of the security proof at the same time can fail each other. Run it alone.
- The Supabase free project pauses after about a week idle. The CLI cannot restore it; the dashboard can.
- `npx supabase migration new` has hung once after creating its file. If it does, the file exists; stop the process.
- When replacing a function, copy its current text from the latest migration that defines it, not from memory.

**Next.js and the build**
- Next 16 has breaking changes: read `node_modules/next/dist/docs/` before writing Next code from memory.
- Calling `Date.now()` in a page component fails lint. Put time-based reads in a helper in `src/lib`.
- A webpack build has no Tailwind loader. `postcss.config.mjs` is what gives it styles. Do not remove it because the normal build does not need it.
- Do not set `output: "standalone"` in `next.config.ts`: `next start`, which the tests use, is then the wrong way to start. Hostinger sets it itself.

**Pages and data**
- The API returns at most 1,000 rows without saying so, and a long list of ids does not fit in one request. Use `fetchAll` and `inChunks`. A practice session can be 2,000 questions; a page that read them in one request could not open.
- Every list of tests for anyone but its owner needs `.is("owner_id", null)`, or students' private tests appear in it.
- The test form must never save a previous year paper: it would reset it to 125 questions and 180 minutes.
- Never put a star or other text inside a form label. The browser tests look fields up by their exact label; a star in the label broke every login in the suite. Draw it with CSS.
- The homepage carousel moves by itself. A browser test must not depend on which slide is showing.
- A long brand name beside the logo pushed the header off a 320 px screen. Check narrow widths after any header change.

**Tests**
- A Playwright run on a busy machine proves nothing. Check `uptime` first; rerun a failing spec alone before believing it.
- Do not rebuild the app (`npm run build`) while a browser run is using it: both use the same `.next` folder.
- Do not edit a spec file while a run that includes it is going.
- The browser suite makes dozens of sign-ins, and Supabase allows about 30 per 5 minutes from one address. Do not run it twice back to back.
- While a browser spec runs it creates throwaway data (an "E2E ..." post or subject can show on the site for a few minutes). It removes it itself.
- Playwright does not typecheck. Run `npm run typecheck` after editing a spec.

**Working method**
- Shell one-liners with backticks or quotes inside `node -e '...'` break. Write a small script file instead.
- When replacing text with a string that contains `$`, use a function as the replacement, or `$'` and `$&` are expanded.
- The whole browser suite has not been run in one go since the redesign of 15 and 16 December, and that work has had no independent review. Do both before trusting it with real students.

## Part 5. Where to look things up

| Question | File |
|---|---|
| What is in scope, what was decided and why | `docs/PROJECT_APPROACH.md` (decisions in section 22, open questions in 21) |
| How the work is done here | `docs/SESSION_HANDOFF.md` |
| How the system fits together | `docs/kt/architecture.html`, `docs/kt/how-it-works.html` |
| What is built and how sure we are | `docs/kt/work-done.html`, `docs/QA_CHECKLIST.md` |
| What to do next | `docs/kt/next-steps.html` |
| Going live | `docs/DEPLOYMENT.md`, `docs/ACCESS_AND_ACCOUNTS.md`, `docs/RAZORPAY_SETUP.md` |
| Running the console | `docs/OPERATOR_GUIDE.md` |
| Loading the content again | `scripts/content-load/README.md` |
