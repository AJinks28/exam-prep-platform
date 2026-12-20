# Release 2: the client's review of the live site

The plan for the second release, written 2026-12-17 from the client's review of the demo deployment. Branch: `feat/release-2-client-review`. Any Claude session picking up a step reads this file first, then `CLAUDE.md` and `docs/kt/LLM_GUIDE.md` (rules and traps). Tick a step's box when it is merged-ready, and add what was verified under it.

**Sources:** the owner's list of 2026-12-17 (eight points, below); the client's two design files `Homepage - desktop.pdf` and `Homepage - mobile.pdf` (kept outside the repo, in the owner's `Desktop/Projects/PQ docs/`; a copy of the words is in step R2-03 so a session does not need the files); the client's "words to change" and "pricing" notes (images sent in chat, transcribed in R2-03 and R2-04). **The client's correction:** the design's "All 40 subjects, in five groups" section is skipped; the current subjects section stays as it is.

## 0. Read this before any step

- **The live site runs on `pharmquest-live`** (Mumbai, `immkrpcfcjxsrqfogacz`, DEC-90). **Never** run `npm run test:rls`, `npm run test:e2e`, `supabase/seed.sql` or `scripts/demo-accounts.mjs` against it. This folder's `.env.local` and CLI link point at `exam-prep-dev` (development): check `supabase/.temp/project-ref` says `mlowdlsjgrxsmpazktyb` before any test run. Migrations go to development first, then to live from the separate clone `pq-live-ops` (linked to live), after the owner's yes.
- **Deploying** is a zip upload in Hostinger (git deploy is off for shared accounts): `git ls-files` minus `docs/`, zipped, uploaded, build command `npm run build:webpack`. Only the owner deploys.
- **Model per step** (the owner's choice, to save cost): the column "Build" says which model writes the code. Opus plans and writes anything that touches SQL, access rules, redirects or payments; Sonnet writes content and layout. **Every step that changes behaviour gets a review by a fresh Opus session** that did not write it (`docs/kt/LLM_GUIDE.md` §2.2). Switch with `/model` or start a new session pointed at this file.
- Content (words) lives in `src/content/*.ts`, never inline in pages. Never put text inside a form label (the browser tests find fields by exact label).

## 1. The owner's list (2026-12-17) and where each goes

| # | The client said | Step |
|---|---|---|
| 1 | Every page takes 3 to 4 seconds (also on localhost) | R2-01 |
| 2 | Free trial on the homepage: 5 previous-year papers and 1 subject | R2-02, R2-03 |
| 3 | Student testimonials: 5 dummy reviews, names Neha Sharma, V Sai Kiran Reddy, Anshika Arora, Pulkit Jain, Pranavi Patil | R2-05 |
| 4 | Dashboard: rename "Your numbers" to an achievement heading | R2-06 |
| 5 | After a test or paper, the whole answer sheet with explanations is one page a student can copy and share | R2-07 |
| 6 | Free access is hidden: the homepage, "How it works" and the FAQ suggest paying first | R2-03 |
| 7 | The client's word and pricing notes | R2-03, R2-04 |
| 8 | The client's homepage design (desktop and mobile PDFs), without the five subject groups | R2-03 |

## 2. Steps

| Step | What | Build | Migration | Needs first |
|---|---|---|---|---|
| R2-00 | Commit the hotfix already live; a separate development project | Owner + Opus | No | Owner: git identity decision |
| R2-01 | Speed | Opus (measure, plan), Sonnet (loading screens) | No | R2-00 for browser checks |
| R2-02 | One free subject | Data by owner; optional SQL by Opus | Optional | Client: which subject |
| R2-03 | Homepage redesign, words, FAQ, free offer | Sonnet | No | Client: hero question's explanation |
| R2-04 | Pricing: Free card, per month, includes, carry the plan | Sonnet (cards), Opus (carrying the plan) | No | |
| R2-05 | Testimonials | Sonnet | No | Owner + client: decision D3 |
| R2-06 | Dashboard heading | Sonnet | No | Client: exact words (D4) |
| R2-07 | Answer review harder to copy | Opus (design), Sonnet (build), Opus (review) | No | Owner: decision D5 |
| R2-08 | Review, full checks, deploy | Opus review; owner deploys | | All above |

Order: R2-00, then R2-03 + R2-04 + R2-05 + R2-06 (one session, same page area), then R2-01, R2-07, R2-02. One commit per step at least.

### R2-00. Housekeeping before code

- [x] **Done (commits 5d84c3e to cd89513):** commit what is already live but uncommitted: `package.json` script `build:webpack` (Hostinger's build list only offers scripts), the About Us contact lines as links (`src/content/about-client.ts`), and the docs of DEC-89 and OQ-37. **Blocked on the owner:** on the new laptop `user.email` comes from global config, not `.git/config`, and the remote is HTTPS (CLAUDE.md: confirm before any commit).
- [x] Development has its own project again (DEC-90): live moved to Mumbai, `exam-prep-dev` is development. Its content is the client's real bank (no `seed.sql` needed). Still to do by the owner: its Site URL back to `http://localhost:3000` and its redirect URLs to localhost only.

### R2-01. Speed (item 1)

**Measured 2026-12-17 from India:** public pages without database reads (`/login`, `/about`, `/terms`) answer in 0.2 s; the homepage (reads plans, subjects, posts) 0.7 s warm and 2.3 s after an idle stop; one request from India to the Supabase project takes about 0.4 s. Pages of a signed-in student read several things, one after another, from a database in **eu-west-1 (Ireland)**, while Hostinger runs the app in **ap-south-1 (Mumbai)**: each read crosses between the two. No route has a `loading.tsx`, so a click shows nothing until the whole page is ready. Sign-in checks already use `getClaims()` (verified locally with the asymmetric key), so they are not the cause.

- [ ] A. Measure per page: the signed-in pages (dashboard, practice, tests, papers, results, admin overview) with the server's own timing; list each page's reads and which run one after another. Write the numbers here.
- [ ] B. `loading.tsx` for the student and admin areas: the click answers at once with a skeleton. (Sonnet.)
- [ ] C. Run independent reads together (`Promise.all`) in the pages A finds slow. (Sonnet, Opus review.)
- [ ] D. The homepage's public data (plans, subjects, latest posts) may be cached for a few minutes. Signed-in pages are never cached (approach doc §6). Needs a DEC entry.
- [x] E. **Done (D1, DEC-90):** the live database moved to Mumbai; the homepage went from 0.74–2.25 s to 0.28–0.73 s. Was: move the live database to Mumbai. Every read gets about four times shorter; this is the only fix for the distance. It is a new Supabase project in `ap-south-1`, migrations, the content load (`scripts/content-load/`) or a dump and restore, the auth settings again, and new keys in Hostinger. Best done with R2-00's second project.

Done when: each listed page's time is written here before and after, and a click always shows something within 0.3 s.

### R2-02. One free subject (item 2)

Today (DEC-87): a chapter is free by `chapters.is_free`; the five newest papers are free; no ordinary chapter is. A student without a plan practises **one chapter at a time**; a whole subject is refused even if all its chapters are free.

- [x] Pharmacology III (D2): its 7 chapters marked free on `pharmquest-live` (12 free chapters with the 5 papers).
- [x] **Done (D8, migration 34 `20261217140000_free_whole_subject.sql`, DEC-91):** `subject_is_free(uuid)` (active, not the previous-year subject, at least one active chapter, every active chapter free); `start_practice_attempt` and `record_practice_answer` accept a whole free subject; the practice page offers "All chapters" for it. Applied on `exam-prep-dev`, RLS proof 693 checks; `e2e/free-tier.spec.ts` has a test for it. **Applied on `pharmquest-live` 2026-12-17** from `pq-live-ops` with the owner's approval; checked read-only: Pharmacology III has 7 of 7 active chapters free, so it is free whole; the previous-year subject (5 of 40) is not; only service_role can call `subject_is_free`. Was: optional (ask the owner): let a student without a plan practise the whole subject when every active chapter of it is free. That changes `start_practice_attempt` (copy its current text from the latest migration that defines it, LLM_GUIDE Part 4), and needs RLS proof checks and a mutation check. Opus.
- The homepage words in R2-03 say "Free chapters + 5 previous-year papers": correct with or without the option.

### R2-03. Homepage redesign, words and FAQ (items 2, 6, 7, 8)

Build the homepage as in the client's design, top to bottom. All words go in `src/content/home.ts`. Keep the current subjects section (the client dropped the five groups). Check 320 px, 768 px and 1280 px (the header broke at 320 px once).

1. **Header:** logo + PharmQuest; links Subjects, How it works, Pricing, FAQ, Blog (anchors on the homepage, Blog to `/blog`); right: "Log in", button "Start free" (to `/register`). Mobile: logo, Log in, Start free on one row, the five links on a row below.
2. **Hero:** heading "Crack GPAT with 38,000+ MCQs and 39 years of PYQs"; text "Practise by subject, take full mock tests and learn from a clear explanation for every answer."; button "Start free"; under it "Free chapters + 5 previous-year papers. Plans from ₹349." The price comes from the cheapest active plan in the database, not typed. Right (below on mobile): the **"Try a question" card**, label "Pharmacology", question "Which of these drugs is a selective β1-adrenergic blocker?", options A Propranolol, B Atenolol, C Nadolol, D Timolol, line "Choose an answer to see its explanation." Clicking an option shows right or wrong and an explanation. **This one question is written in the page, not read from the database** (a visitor must read nothing from the bank). Correct answer B; the explanation text needs the client's approval (D6); a draft: "Atenolol blocks β1 receptors selectively, mainly in the heart. Propranolol, nadolol and timolol block β1 and β2 alike."
3. **The carousel stays** (D7, the owner): the design has none, so it goes right below the new hero unless the owner says otherwise. The ₹1 slide stays (OQ-34 unchanged).
4. **Amber band, four figures:** "38,000+ practice MCQs", "39 years of previous papers", "Every answer explained", "Experts write and review questions".
5. **Built only for GPAT:** text "Pick a subject, solve questions, then test yourself in the real format: 125 questions in 180 minutes." Four cards: Practise your way / "Choose a subject, a chapter or a random mix, and filter by difficulty."; Real GPAT-style mocks / "Skip, mark and return to questions, as you would in the exam."; Learn from every mistake / "See your score right away, with the correct answer and why it is right."; Know what to revise / "Track your accuracy by subject and bookmark questions to solve again." **Check each claim against the code** (a free student cannot filter the whole bank; say nothing the platform does not do, DEC-67).
6. **How it works:** 1. Create a free account / "Register and verify your email address." 2. Try it free / "Solve selected chapters and 5 previous-year papers." 3. Find weak areas / "Review your results and focus on what needs work." 4. Upgrade when ready / "Unlock everything with UPI, card or net banking."
7. **Subjects:** the current section, unchanged.
8. **Pricing:** R2-04.
9. **Testimonials:** R2-05 (the design has none; place it after pricing).
10. **FAQ "Questions students ask"**, left: "Something else? Email founder@pharmquest.in" (a link). Questions and answers:
    - Who is PharmQuest for? / B.Pharm students and graduates preparing for GPAT.
    - What can I use for free? / Selected chapters and 5 previous-year papers. Upgrade when you want everything.
    - Are previous-year questions explained? / Yes. Every practice MCQ and every previous-year question has an explanation. (**Check against the data:** do all paper questions have an explanation? If not, tell the owner before using this answer.)
    - Do plans renew automatically? / No. You pay once, and access ends when your plan does. Buy another plan only if you want to continue.
    - Can I get a refund? / Fees are generally non-refundable once premium access is active. If you were charged twice, or paid but did not get access, email founder@pharmquest.in and we will check it. See the refund policy for full details. (Link the refund policy.)
    - How can I pay? / UPI, debit and credit cards, and net banking. Access starts once your payment is confirmed.
    - Can I use more than one device? / Yes, one at a time. Logging in on a new device signs you out of the previous one.
    - What if I find a mistake in a question? / Use the Report button on the question and our team will review it.
11. **Plan your preparation**, link "See all guides" (`/blog`): three posts that exist in `seed-blogs.sql`: Complete GPAT preparation guide / "Strategy, syllabus, books and timeline."; Complete GPAT syllabus / "A subject-wise and topic-wise breakdown."; 3-month GPAT study plan / "A week-by-week preparation schedule." Link by slug; hide a card whose post is not published.
12. **Final band:** "Solve your first GPAT questions today, free." and an amber "Start free".
13. **Footer:** PharmQuest / GPAT exam prep; Contact: the email, "Instagram: @pharmquest_india" (links), About us, Contact us; Policies: Refunds and cancellation, Terms and conditions, Privacy, Cookies, Disclaimer, Copyright; the line "© 2026 PharmQuest. An independent platform, not affiliated with NBEMS, PCI or any government examination authority."

**Done 2026-12-17** (all 13 points; the hero, try-question card, figures, GPAT section, how it works, FAQ, guides, final band, footer and header "Start free"; words in `src/content/home.ts`). Each plan card also keeps its length ("for 3 months") and its description from the console. About Us and Contact Us sit in the footer's Contact column, the six policies under "Legal". Update `e2e/home.spec.ts` and `e2e/static-pages.spec.ts` for the new words (they run only after R2-00). Unit tests for any rule (the cheapest price, the per-month figure).

### R2-04. Pricing (item 7)

- [x] Heading "Every paid plan unlocks everything", text "Just choose how long you need. One-time payment. No auto-renewal."
- [x] Cards (`src/lib/marketing/pricing.ts`, unit tested): **Free ₹0** "Selected chapters and 5 previous-year papers", button "Start free" (outlined); each plan with its price and "About ₹X a month" (price ÷ months, rounded: ₹116, ₹92, ₹62 today, computed, not typed); the longest plan marked "Best value", dark card, amber button, with "46% less than four 3-month plans" (computed from the shortest plan; leave the sentence out if it does not compute). Buttons "Get 3 months" and so on, from the plan's length.
- [x] Under the cards: "**Every paid plan includes:** all 38,000+ MCQs, 39 years of previous papers, an explanation for every question, full mock tests and performance analysis."
- [ ] **Deferred (payments are off):** a plan's button goes to `/register` for a visitor and `/subscribe` for a student; the chosen plan is not carried. **Carry the chosen plan** (Opus): a visitor's "Get 6 months" goes to register (or login) and, after verifying and signing in, lands on `/subscribe` with that plan picked. Use the existing safe redirect (`src/lib/auth/redirect.ts`); pass the plan's id only and check it against active plans on `/subscribe`; never an outside address. Payments stay off until Razorpay (the button shows the existing "not open yet" state).
- [ ] The same cards on `/subscribe` if simple; else only the homepage (ask). Not done: only the homepage.

### R2-05. Testimonials (item 3)

- [x] Five cards in `home.ts`: Neha Sharma, V Sai Kiran Reddy, Anshika Arora, Pulkit Jain, Pranavi Patil, each with a short GPAT-specific quote (drafted, approved by the client).
- [ ] **Decision D3 before it goes live:** reviews by people who did not write them, shown as real students on a public site, are fake reviews; Indian consumer rules (the Consumer Protection Act and its guidelines on online reviews) treat them as misleading. Recommended: build and show it on the branch; on the live site either label the section "Sample reviews" or switch it off (one flag in `home.ts`) until real students' words, with their consent, replace them.

### R2-06. Dashboard heading (item 4)

- [x] `src/app/(student)/dashboard/page.tsx` line ~137: "Your numbers" becomes the client's words (D4; proposed "Your achievements"). Check `e2e/` for the old text.

### R2-07. The answer review is harder to copy (item 5)

Today: after a test or paper, `/results/<id>` shows every question with the correct answer and explanation on one long page (hidden when the plan ends, DEC-61). **Nothing in a browser can stop a determined copy** (a screenshot, a phone camera). The aim is to stop the easy bulk copy and to make a leak traceable. Proposed, in order of value (D5 for the owner):

1. **Ten questions a page** in the review (D5), with the same question list on the left as the test screen, and Previous / Next. A select-all then copies ten questions, not 125.
2. **A faint watermark** with the student's email across the review. A shared screenshot names who shared it.
3. **No selecting, copying, right-click or printing** on the review (CSS `user-select: none`, a `copy` handler, print styles that hide the questions). Cheap; it stops casual copying only, and screen readers still work.

**Done (D5) 2026-12-17:** 1 and 3. `src/components/tests/review-list.tsx` shows ten a page with Previous, page buttons ("1–10", "11–20", ...) and Next, above and below the list (page buttons instead of the test screen's question list: simpler, the same effect); `src/lib/tests/review-pages.ts` (unit tested) does the paging. The list has `select-none`, and copy, cut, drag and the context menu are cancelled; printed, the page shows the score and "The review of the questions is not printed." No watermark. Still to add in R2-08: a browser test with more than ten questions (every current results test has ten or fewer).

Not proposed: disabling the review, or a time limit on it (students need it to learn). Free papers' reviews are open to every registered student anyway.

### R2-08. Review, checks, deploy

- [ ] A fresh Opus session reviews the branch (security, correctness, delivery: LLM_GUIDE §2.2), and every finding is checked and fixed.
- [ ] `npm run typecheck`, `lint`, `format:check`, `test`, `build:webpack`, each alone, exit 0; `npm audit --omit=dev` (the `semver` advisory of DEPLOYMENT.md C5).
- [x] After R2-00: the browser suite once against the **development** project, on a quiet machine. **Done 2026-12-17 on the final code (59718c8):** the 14 files that had failures in the first full run 145 of 145 (three of them after a rerun of two files) (the area-wide loading screens answered 200 for an unknown id, fixed by loading screens only on pages that cannot be not found; the device lock tests never chose a subject, needed since DEC-84; the rest were network drops on a phone hotspot), the other 13 files 105 passed, 21 skipped as in every run (250 passed and 21 skipped of 271). Lint, typecheck, format, 780 unit tests, `build:webpack` pass; `npm audit --omit=dev` only the known `semver` advisory.
- [ ] Docs: approach doc §1, §19, DEC entries (the next is DEC-91; DEC-91 is D8's migration), OQ entries (the next is OQ-38), `docs/QA_CHECKLIST.md`, `docs/DEMO.md`.
- [ ] Owner: pull request in the browser, merge, zip, upload, the smoke test of DEPLOYMENT.md §3.

## 3. Decisions (owner, 2026-12-17)

| Id | Question | Answer |
|---|---|---|
| D1 | Move the live database to Mumbai? | **Yes, done 2026-12-17 (DEC-90):** `pharmquest-live`, ap-south-1; `exam-prep-dev` is development again |
| D2 | Which subject is free? | **Pharmacology III** (7 chapters, 500 questions; the assistant's pick on the owner's "take anyone") |
| D3 | Dummy testimonials on the live site? | **Shown as written, no "Sample" label** (the owner's decision: the client wants them for investors; the five names are people of the client's who are taking GPAT). The risk was explained (R2-05). Get each named person's agreement to the words shown under their name |
| D4 | The dashboard heading | **"Your achievements"** |
| D5 | Review protections | **10 questions a page** (not one), **no watermark**, **block selecting, copying and printing** on the review |
| D6 | The hero question's explanation | **Use the draft** in R2-03 |
| D7 | The carousel and the ₹1 slide | **Keep the carousel as it is.** **The new hero first, the carousel right below it** |
| D8 | Whole-subject practice for a free subject | **Yes** (R2-02 option, Opus, migration) |
