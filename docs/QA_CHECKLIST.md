# QA checklist and results

Manual QA per module (section 17 of `PROJECT_APPROACH.md`), taken from the acceptance criteria in section 18. Re-run before the demo (13 Nov, which can move: quality comes first) and again in Week 5.

How the checks were run: a real browser (Playwright) against the development Supabase project, with throwaway users created through the admin API and deleted afterwards. Email links were generated with the admin API because custom SMTP does not exist yet (OQ-15).

Automated checks that must stay green: `npm run lint`, `npm run typecheck`, `npm test` (524 tests), `npm run build`, and the RLS proof `npm run test:rls` (437 checks, development project only). CI runs the first four on every push. The browser suite `npm run test:e2e` (218 tests in 20 files, about 20 minutes, development project only, by hand) is the repeatable version of the manual browser checks below; the Week 5 pass (W5-02, at the end of this file) lists which spec covers which acceptance criterion.

## Week 1, run 2026-10-30

### Authentication

| Criterion | Check | Result |
|---|---|---|
| AC-AUTH-01 | Registration rejects an empty form, bad mobile, short password, mismatched confirmation, bad email; keeps typed values after an error; password fields cleared. **Extended by DEC-72** (college, city, state): see "Student details at sign-up" below | Pass (the original checks; the DEC-72 browser specs are written, not yet run) |
| AC-AUTH-01 | Duplicate mobile of a confirmed account gives "already registered"; a recent unconfirmed signup gives a "waiting for verification" message and is not deleted; one unconfirmed for 2 hours or more (twice the email link lifetime) is replaced | Pass |
| AC-AUTH-01 | An email address Supabase cannot deliver to shows a message on the email field | Pass |
| AC-AUTH-01 | Password limit counts bytes (25 euro signs = 75 bytes is rejected) | Pass |
| AC-AUTH-02 | Unverified email cannot log in and sees a clear message | Pass |
| AC-AUTH-03 | Verification link (admin-generated) lands on `/login?verified=1`; the user can then log in; a reused link is rejected | Pass (link flow). Real email delivery not tested |
| AC-AUTH-04 | Reset flow (admin-generated link): short and mismatched passwords rejected, current password refused, success goes to `/login?reset=1`, old password stops working, new one works, sessions cleared | Pass (link flow). Real email delivery not tested |
| AC-AUTH-04 | A rejected new password does not cost the device lock; a successful reset releases it | Pass |
| AC-AUTH-05 | Login on device B bounces device A on its next request with the "another device" message; B is unaffected | Pass |
| AC-AUTH-06 | Logout clears the cookie and revokes the row; replaying cookies copied before logout is rejected | Pass |
| AC-AUTH-06 | Logout on a device that was already replaced does not revoke the new device's lock | Pass (bug found in review, fixed) |
| AC-AUTH-07 | Logged-out visitors are sent to login with `next`; a student cannot open `/admin`; logged-in users are sent away from login and register | Pass |
| AC-AUTH-08 | Profile created automatically with role `student`; role cannot be changed by the user | Pass (browser and RLS proof) |
| Lock matrix (section 10.3) | Two devices, deleted cookie, tampered cookie, several tabs in one browser, admin on two browsers, logout and login again, password reset | Pass |
| Session safety | A session whose profile no longer exists lands on `/login`, with no redirect loop | Pass (bug found in review, fixed) |
| Session safety | A link to `/auth/signout` does not sign out a healthy session; `?next=/auth/signout` cannot log a user out after login; open-redirect attempts (`//host`, `/.//host`, `/\host`) are ignored | Pass |

### Homepage and static pages

| Criterion | Check | Result |
|---|---|---|
| AC-HOME-01 | All section 14 sections present; no horizontal scroll at 360, 768 and 1280 px; FAQ opens and closes; skip link; one `h1` | Pass |
| AC-HOME-01 | Section menu on screens under 768 px opens, lists four sections, closes on tap | Pass |
| AC-HOME-02 | Visitor buttons go to `/register`; logged-in student to `/subscribe`; admin to `/admin`; header shows Log in and Register, Dashboard, or Admin | Pass |
| AC-HOME-03 | Subjects and pricing come from the database (₹ en-IN formatting, plan lengths) | Pass |
| AC-STATIC-01 | Six static pages linked from the footer (eight since DEC-76: About Us and the Cookie Policy added; the "Static pages" rows below are the W5-01 record, six pages) | Pass (2026-11-12; eight pages on 2026-11-22, the spec passed in the run of 2026-11-22): see "Static pages" below; the text is template text, not reviewed by the client or a lawyer |

### Security and quality

| Criterion | Check | Result |
|---|---|---|
| Section 9 | Security headers (`X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`) on `/` and `/login` | Pass |
| AC-QA-01 | Lint, typecheck, build, tests | Pass |
| AC-QA-02 | RLS on every table, isolation proof passes, checked by mutation (a forgotten function revoke, a leaking policy on the answer key, a student update policy, a write grant on the lock table each fail the script) | Pass |
| AC-QA-03 | No secrets in the repository or history (scanned across all branches) | Pass |
| AC-QA-04 | README steps followed from a clean clone (install, typecheck, lint, format, tests, build with variables set, homepage served from the development database) | Pass |

## Second review round, run 2026-10-30

All of the following were re-run after the fixes. The session scenarios were run twice: before and after the decisions were moved into tested pure functions.

| Area | Check | Result |
|---|---|---|
| Sessions | A replaced device that logs out does not revoke the new device's lock; logout on the owning device does release it (replayed cookies are rejected) | Pass |
| Sessions | A link to `/auth/signout` leaves a healthy session alone (students and admins); `?next=/auth/signout` is ignored; the real bounce still shows the "another device" message and leaves the new device unaffected | Pass |
| Sessions | A deleted user with a live token lands on `/login` once, with cookies cleared and no false message; `/login` and the homepage still load (no redirect loop) | Pass |
| Password | A rejected new password (same as the current one) keeps the device lock | Pass |
| Verification | An unverified login offers a "Resend verification email" button; an ordinary wrong password does not; the answer is the generic "if that address has a sign-up" message | Pass (the button and answer; no email was delivered, see below) |
| Mobile menu | Closed: no `aria-controls`; open: points at the menu; Escape and a tap outside close it; choosing a section closes it and scrolls; the button is 44 by 44 px | Pass |
| Paths | `/%61dmin`, `/%41dmin`, `/admin%2F`, `/ADMIN` are plain 404s (nothing to bypass); the real `/admin` redirects when signed out | Pass |
| Build | No `[auth:current-user]` error line in the build output | Pass |
| RLS proof | Seven deliberate weaknesses each fail the script: a policy ignoring `is_active`, a table-wide grant on `attempt_questions`, a dropped report index, an inverted `questions` policy, default privileges that grant to anon, a leaking `tests` policy, an anon grant on `payments` | Pass |

## Week 2, run 2026-11-02

### W2-01 Admin shell

| Criterion | Check | Result |
|---|---|---|
| AC-AUTH-07 | A signed-in student who opens `/admin` is sent to `/dashboard` | Pass |
| W2-01 | Admin at 1280 px: sidebar and header with the admin's name, Overview marked `aria-current="page"`, no menu button, no horizontal scroll | Pass |
| W2-01 | Admin at 360 px: sidebar hidden, menu button and Log out are 44 px high, no horizontal scroll; the menu closes on Escape, on a tap outside and on a link tap | Pass |
| W2-01 | The same admin signed in on a second browser: both stay in `/admin` (the device lock is for students only) | Pass |
| W2-01 | Log out from the admin header goes to `/login`; `/admin` then redirects to `/login` | Pass |

### W2-02 Subjects and chapters

| Criterion | Check | Result |
|---|---|---|
| AC-ADM-01 | Subjects list shows the seed subjects in order with chapter and question counts; a student sent to `/dashboard`, a logged-out visitor to `/login` | Pass |
| AC-ADM-01 | Add a subject: empty name, a name with no letter or digit and a 301-character description are rejected with the typed values kept; a valid one is added last and the form clears | Pass |
| AC-ADM-01 | A duplicate name in another case, and a different name with the same slug, are both refused with a clear message | Pass (an exact duplicate gets the "or a very similar one" wording: Postgres reports the slug rule first) |
| AC-ADM-01 | Move up and down changes the order; the first Up and last Down buttons are disabled; deactivating hides the subject from the homepage and shows an Inactive badge; activating brings it back | Pass |
| AC-ADM-01 | Rename a subject (a taken name is refused, a valid one saved), clear its description; the slug stays the same after a rename | Pass |
| AC-ADM-01 | Chapters: add, duplicate name in the same subject refused, rename (duplicate refused), reorder, deactivate, delete an empty one | Pass |
| AC-ADM-01 | Delete is blocked with a "deactivate instead" message for a subject with chapters, for a seeded subject with questions, and for a seeded chapter with questions; seed data unchanged afterwards. Deleting an empty subject goes back to the list | Pass |
| W2-02 | A malformed id and an unknown id on `/admin/subjects/[id]` give a 404 | Pass |
| W2-02 | 360 px: no horizontal scroll on either page; row buttons are 44 px high | Pass |

Not exercised: a student calling the server actions directly (each starts with `requireAdmin()`, and the admin-only policies sit behind it; the RLS proof already covers student writes to these tables).

### W2-03 Questions (text only)

| Criterion | Check | Result |
|---|---|---|
| AC-AUTH-07 | A student sent to `/dashboard` from `/admin/questions` and `/admin/questions/new` | Pass |
| W2-03 | List: 28 questions over 2 pages of 25, Next and Previous work, the menu marks Questions as current; a page past the end shows a message and a link back; junk filter values in the address are ignored | Pass |
| W2-03 | Filters (difficulty, status, subject) and the search box narrow the list; Clear resets the fields and so does Back; searching for `100%` finds only the literal "100%" question, not "100 sure" | Pass (two bugs found and fixed: stale filter fields after Clear, Back) |
| AC-ADM-02 | Saving with nothing filled in lists every missing field; a gap between options, a repeated option text, an empty correct option and a blank explanation are each refused with their own message | Pass |
| AC-ADM-02 | After a refused save every field keeps what was typed, including the subject, chapter and the chosen correct option | Pass (bug found and fixed: React's form reset dropped the subject and chapter) |
| W2-03 | The chapter list follows the chosen subject; a chapter id that does not exist for the subject is refused with a message and nothing is changed | Pass |
| W2-03 | Create goes back to the list; the edit page shows the stored options, correct option, difficulty and status; an edit (option text, correct option, status, explanation) shows "Saved." and survives a reload; the database holds one answer key per question | Pass |
| W2-03 | Line breaks typed in the question are stored as LF, not CRLF | Pass (bug found and fixed) |
| W2-03 | Delete: a question a student has practiced is refused with "set it to draft"; an unused one is deleted and the page goes back to the list | Pass |
| W2-03 | `/admin/questions/[id]` with a malformed or unknown id gives a 404 | Pass |
| W2-03 | 360 px: no horizontal scroll on the list and the form | Pass |
| AC-QA-02 | RLS proof: a student and an admin JWT cannot run `admin_save_question`; through `service_role` it creates, edits and keeps one answer key; it refuses a bad correct option, five kinds of malformed options, a chapter of another subject and an unknown id; a blank explanation leaves no question behind (atomic) | Pass (133 checks); five deliberate weaknesses each fail the script: execute granted to `authenticated`, no correct-option check, the solution insert error swallowed, repeated keys allowed, an edit overwriting the author |

Not exercised: a student calling the server actions directly (each starts with `requireAdmin()`, and the function is closed to every user role); the practice screens that will show these questions (W2-05).

### W2-04 Bulk upload

| Criterion | Check | Result |
|---|---|---|
| AC-AUTH-07 | A student and a logged-out visitor are sent away from `/admin/questions/import` and from the template download | Pass |
| AC-ADM-04 | The template downloads as `question-import-template.csv` (text/csv, attachment, no-store, UTF-8 byte order mark, header and two example rows); the page explains the columns, limits and rules | Pass |
| AC-ADM-04 | A clean CSV previews as "7 rows read: 7 ready to import" with a sample, then imports; the database holds 7 questions each with one answer key; names in other case and spacing resolve, `b` becomes `B`, `Hard` becomes `hard`, `₹`, a quoted comma and a quoted line break survive | Pass |
| AC-ADM-04 | A file with every kind of mistake lists each one with its row and column: unknown subject, unknown chapter, bad difficulty together with a gap between options, a repeat of an earlier row, a question already stored, a missing explanation, a correct option with no text, a repeated option text; a blank line is skipped | Pass (bug found and fixed: row numbers after a blank CSV line were one too low) |
| AC-ADM-04 | "Import 2 questions" imports only the valid rows and says how many were skipped; uploading the same file again reports every row as already existing and offers nothing to import | Pass |
| AC-ADM-04 | Extra columns are listed as not used; an optional `status` column makes a draft | Pass |
| AC-ADM-04 | `.xlsx`: header names in other case, numbers in option cells and a second chapter read correctly; a real `.xlsx` named `.csv` is read as a workbook (the format comes from the bytes) | Pass |
| AC-ADM-04 | Refused with a plain message: a CSV that is not UTF-8 (how to save it), an empty file, a header with no questions, missing columns (named), a text file, a zip of garbage, more than 5,000 rows, a file over 5 MB (before it is sent) | Pass (the empty-file message was wrong and was fixed) |
| AC-QA-02 | Hostile files: a 2.4 MB file that inflates to 1.5 GB is refused in about 0.6 s without being opened and the server's memory does not grow; a file whose headers understate its size fails inside the reader; an XML entity-expansion file and an external-entity file are read as plain text, nothing is expanded or fetched | Pass |
| W2-04 | The preview is checked again at import: the same question stored behind an open preview makes "Import" refuse with "The result changed since the preview", and nothing is imported | Pass |
| W2-04 | 5,000 rows: preview in 1.3 s, import in 3.3 s, 5,000 questions and 5,000 answer keys; the same file again lists the first 200 of 5,000 problems with a "showing the first 200" note (2.8 s) | Pass |
| W2-04 | 360 px: no horizontal scroll on the page or with a long problem list | Pass |
| AC-QA-02 | RLS proof (161 checks): a student and an admin JWT cannot run `admin_import_questions` or its helper; through `service_role` it imports with the right answer keys, refuses a bad row anywhere (all or nothing), a chapter of another subject on the last row, blank text, empty and malformed input, and more than 5,000 rows; 5,000 rows import in under 10 s | Pass; eight deliberate weaknesses each fail the script |

Not exercised: a student calling the import server actions directly (each starts with `requireAdmin()`, and the SQL functions are closed to every user role); a very large stored question bank (the duplicate check pages through stored stems 1,000 at a time and was tried with 5,000); Excel itself (the `.xlsx` files were built by script, not saved from Excel; save one from Excel before the client's first batch).

### W2-05 Practice mode

| Criterion | Check | Result |
|---|---|---|
| AC-TEST-01 | A student with no subscription, and one whose subscription ended by date, sees "Practice needs an active subscription" with a link to the plans and no start form | Pass |
| W2-05 | Unknown and malformed session ids give a 404; another student gets a 404 for a session that is not theirs, and sees none of its sessions in their own list | Pass |
| AC-TEST-02 | Start by subject, by chapter (only that chapter's published questions: the draft in it is never drawn) and at random; the count is respected; asking for easy questions in a hard-only chapter says "No published questions match" and the form keeps its choices | Pass |
| AC-TEST-02 | Choose an option, press Check: right and wrong answers show the correct option, a "Correct answer" and "Your answer" label (not colour alone) and the explanation; options lock; a double click on Check stores one answer | Pass |
| AC-TEST-02 | Skip and come back: Skip moves on, the numbered navigator shows correct, incorrect and not answered for each question and jumps back to a skipped one; the stored answers match the screen exactly | Pass |
| AC-TEST-02 | Reloading mid-session opens at the first unanswered question and shows the key again for the answered ones only | Pass |
| AC-TEST-02 | Finish asks first (how many are unanswered), "Keep practicing" returns; the summary shows 2 correct, 2 incorrect, 1 skipped and 50% accuracy for a session of 4 answers and 1 skipped, equal to the counts stored in the database and to the section 8 formula | Pass |
| AC-TEST-07 | The session page's HTML has no explanation text and no answer-key field before Check; the Check response carries the explanation of the one question answered and no other; a reload carries only the explanations of answered questions; the summary page carries explanations for the answered questions and none for the skipped one | Pass (checked with marker text in 11 questions, by reading every response) |
| AC-TEST-01 | The subscription ending mid-session: the questions disappear (the policy hides them), no explanation is shown, "Close this session" works and the summary has the right counts and a note | Pass |
| W2-05 | 360 px: no horizontal scroll on the start form and the session; option rows, navigator buttons and the action buttons are 44 px | Pass (the header links were 40 px and were fixed) |
| AC-QA-02 | RLS proof (210 checks): a student and an admin JWT cannot run the three practice functions; starting is refused for an expired or missing subscription, a bad count, a retired subject or chapter, a mismatched chapter, an unmatched filter, and leaves no attempt behind; a session is exactly the requested number of distinct published questions at positions 1 to n, drawn at random; answers are refused for another student, a question outside the session, a non-option, an expired plan and a finished attempt; the first answer wins; counts are right; a student's own JWT reads the answer they gave but not `is_correct` or the key, and cannot read another student's session | Pass; seventeen deliberate weaknesses each fail the script (finishing twice moving `submitted_at` cannot be observed inside one transaction, so that one is covered only by the counts) |

Not exercised: a student calling the three server actions directly with forged arguments (each starts with `requireUser()` and the database re-checks ownership and the subscription, which the proof covers); `/subscribe` (W4-01), so the plans link goes to the homepage; bookmark and report buttons on practice questions (W2-06 and W3-04).

### W2-06 Bookmarks

| Criterion | Check | Result |
|---|---|---|
| AC-TEST-08 | The bookmark toggle on a practice question shows pressed and unpressed (`aria-pressed`, and the label changes), saves straight away, is remembered when you move between questions and after a reload, and the database holds exactly the bookmarked questions | Pass |
| AC-TEST-08 | The summary shows each question's bookmark state and the toggle works there too | Pass |
| AC-TEST-08 | `/bookmarks` shows a header link, an empty state, the saved question with its subject, chapter and difficulty, and Remove (the list refreshes); the page contains no explanation text | Pass |
| AC-TEST-08 | A question taken down (set to draft) after being bookmarked shows "not available any more" and can still be removed; republishing brings it back | Pass |
| AC-TEST-08 | A student whose plan has ended sees that the bookmarks are kept and returns after renewal, with the count and no question text; after renewal they are listed again | Pass (default accepted by the owner, OQ-20) |
| AC-TEST-08 | Two students: each sees and changes only their own bookmarks (checked in the database) | Pass |
| W2-06 | 360 px: no horizontal scroll in the session or the list; every button and header link is 44 px | Pass |
| AC-QA-02 | RLS proof (211 checks): bookmarking the same question twice with `ON CONFLICT DO NOTHING` works with the student's insert privilege and leaves one row | Pass |

Not covered: the report-a-question button next to Bookmark (W3-04, AC-TEST-08's other half).

### Independent review of Week 2 (2026-11-03): fixes verified

| Area | Check | Result |
|---|---|---|
| Upload security | A 783 KB zip whose index claims zero entries but holds a 480 MB sheet (it passed the old size check and the reader inflated it to 1.4 GB): refused in 0.7 s as unreadable | Pass |
| Upload security | A 17 KB sheet with one cell in column XFD and 3,000 rows (682 MB in the reader before): refused in 0.6 s with "more than 100 columns"; the same sheet without that cell is read | Pass |
| Upload security | The header-lies bomb, the 1.5 GB bomb and a zip of garbage: each refused in under 2.2 s with a plain message; the dev server's memory stays at its baseline | Pass |
| Upload | A semicolon CSV whose questions contain commas (misread as one column before) previews all rows; blank separator rows in a workbook no longer count against the limit | Pass |
| Imports | Two tabs previewed the same 200-row file and clicked Import at the same moment: one imported 200, the other was refused with "added while the file was importing", and the database holds 200, not 400 | Pass |
| Failure handling | With the connection cut, Check and Bookmark show "Could not reach the server" inline; the session stays on screen with the chosen option kept; Check works again after reconnecting | Pass |
| Practice | An answer key corrected after a student answered: the session and the summary say so and the stored score is unchanged; the practice list shows the date in IST | Pass |
| RLS proof (219) | Duplicate in a batch, duplicate of a stored question (other case and spacing), same text allowed in another chapter, and guards that the lock and `FOR SHARE` are in the function definitions; seven deliberate weaknesses of migration 8 each fail the script | Pass |

Not exercised (cannot be observed in one transaction or one browser): the exact interleaving of an answer and a finish; the import lock is checked by the two-tab race above and by its presence in the function definition.

## Week 3, run 2026-11-03

### W3-01 Admin test creation

| Criterion | Check | Result |
|---|---|---|
| AC-ADM-05 | The "Tests" menu entry and the list: empty state, then each test with type, scope, duration, question count, status and its matching count | Pass |
| AC-ADM-05 | The form's live count follows the scope: 18 for a mock test across every subject, 6 for one subject, 1 with difficulty hard, 0 for hard in one chapter; "Choose the scope" while a chapter or subject test is incomplete | Pass |
| AC-ADM-05 | The count excludes inactive subjects and chapters (the same query shape run against the development project: 18, 15 with a chapter inactive, 12 with a subject inactive; flags restored) | Pass |
| AC-ADM-05 | Empty submit, `1e2`, `0` and a number over the limit give field errors; the typed values stay | Pass |
| AC-ADM-05 | Publishing a test that needs more questions than match (50 of 18) is refused with the numbers; exactly enough (18 of 18, 300 minutes) is accepted | Pass |
| AC-ADM-05 | A chapter from another subject (injected into the select) is refused with a field error and no row is created | Pass |
| AC-ADM-05 | After four questions of a subject were set to draft, the list marks the published test "1 short: students cannot start this test", Unpublish works, and Publish is refused with the shortfall | Pass |
| AC-ADM-05 | The edit page is prefilled, the live count and a warning follow the question count, saving a published test with too high a count is refused, a valid edit is saved and survives a reload | Pass |
| W3-01 | With the connection cut the live count says it could not count and the form's Create and Save show "Could not reach the server" inline, keep every field and work after reconnecting (the first version replaced the page with the error page: fixed) | Pass |
| W3-01 | Without a session each `/admin/tests` page redirects to `/login`; 360 px: no horizontal scroll on the list or the form | Pass |
| W3-01 | Independent review (security, correctness, delivery): no critical or high findings; fixed a list that failed entirely when one count failed, an Infinity message for a 400-digit number, and the shortfall hint for `1e2` | Pass |

Not covered: a logged-in student visiting `/admin/tests` (the same `requireAdmin()` guard as every admin page, tested in Week 2); the start-time re-check of the count (W3-02).

### W3-02 Timed test engine

| Criterion | Check | Result |
|---|---|---|
| AC-TEST-03 | `/tests` lists published tests (a "Tests" link in the header); details show type, scope, difficulty, questions and time; Start opens `/attempts/[id]` with the clock at 9:59 for a 10 minute test | Pass |
| AC-TEST-03 | A refresh resumes with the right time (9:22 before, 9:17 after a 3 s wait and a reload); the clock matches the database deadline, and moving the browser's clock forward 10 minutes does not move it | Pass |
| AC-TEST-04 | The navigator shows all five states and they match the database exactly: answered, marked, answered and marked, a visited question whose answer was cleared (not answered), not visited; Skip, Mark for review, Clear answer and Previous work; a resumed attempt treats answered or marked questions as visited | Pass |
| AC-TEST-04 | Answers autosave in order; nothing is judged until the end (`is_correct` stays null in the database) | Pass |
| AC-TEST-07 | Leak audit: no marker text from the explanations, no `correct_option` and no `is_correct` in the page HTML or in any of 7 action responses during a test, and none after a reload | Pass |
| AC-TEST-04 | With the connection cut the page stays, says "Not saved, trying again", keeps retrying and stores the answer after reconnecting; an answer whose saves keep failing (only the save requests blocked) is still counted when the test is submitted | Pass |
| AC-TEST-05 | Submit asks for confirmation with the counts (answered, not answered, marked); Keep working and Escape close it; the dialog takes focus; submitting shows the counts only (no answers) | Pass |
| AC-TEST-05 | The clock reaching zero hands the test in by itself (a 1 minute test); a test left open in a closed browser is finished when the student opens `/tests` or the attempt (marked "time ran out", judged on what was saved, stamped with its deadline) | Pass |
| AC-TEST-05 | Counts match the answer key (3 wrong answers, 2 skipped: 0 / 3 / 2; 1 right and 1 wrong: 1 / 1 / 3, accuracy 50%) | Pass |
| W3-02 | One test at a time: a second Start in a stale tab is refused with a message and a link to the running test; the details page shows Resume instead of Start | Pass |
| W3-02 | Two tabs: a submit in one tab makes the other tab finish with the same counts; a stale tab (opened before any answer) submitting does not erase the answers saved from the other tab (the first version did) | Pass |
| W3-02 | A plan that ends mid-test: the questions still load, answers save, the submit is judged; `/tests` and the details page still offer Resume | Pass |
| W3-02 | Another student's attempt, a finished attempt of another student and a bad id are 404 | Pass |
| W3-02 | 360 px: no horizontal scroll, every target 44 px; the timer bar sticks to the top of the screen on a phone and sits under the sticky header at 768 and 1280 px (the first version scrolled in behind a 157 px sticky header: fixed) | Pass |
| AC-QA-02 | RLS proof (289 checks, 62 new in migration 9 plus 8 added after review): refusals, snapshot exactness per test type, autosave, the grace boundary to the millisecond, judging, idempotence, expiry, lazy finalise, a plan ending mid-test, grants stated directly. Fifteen deliberate weaknesses of the migration each make it fail | Pass |
| W3-02 | Independent review (security, correctness, delivery): no critical or high findings; fixed a stale tab overwriting answers, the clock lagging by the page-load delay, a refused save blocking the others, stacked retry timers, a lapsed plan hiding the running test, unpublished tests listed for an admin, and weak proof checks | Pass |

Not covered: `/results/[attemptId]` (W3-03); a test of more than 50 questions (the limit is 200); a screen reader walkthrough of the test page; a page restored from the browser's back button after a long sleep (the clock is re-measured on mount and every 30 s, but the Back case was not exercised); expiry racing a submit within the same second (the lock is checked in the function text, RISK-22).

### W3-03 Results and per-question review

| Criterion | Check | Result |
|---|---|---|
| AC-TEST-06 | Submitting a test lands on `/results/[id]` by itself (the page refreshes into the redirect); the score (1 of 5), correct, incorrect, skipped and accuracy (50%) match the stored counts and the answer key | Pass |
| AC-TEST-06 | The review lists every question in order with the status (Correct, Incorrect, Skipped), difficulty, the review mark, all options with "(correct answer)" and "(your answer)", the explanation and a bookmark toggle; the key and explanation of skipped questions are shown (the test is over) | Pass |
| AC-TEST-07 | `/results/[id]` for a test still running answers 307 to `/attempts/[id]` with no marker text and no key in the response; the test page after that shows none either | Pass |
| AC-TEST-06 | An expired test (deadline moved into the past, browser closed) shows its result when the result link is opened: "time ran out", judged on what was saved, 1 of 3 | Pass |
| AC-TEST-06 | A key corrected after the test was marked: that question carries the note once, the stored score and counts do not change | Pass |
| AC-TEST-08 | The bookmark toggle on the results page saves, stays pressed after a reload and is listed on `/bookmarks`; each button names its question ("Bookmark question 3") | Pass |
| W3-03 | `/attempts/[id]` of a finished test and the Result links on `/tests` go to the result | Pass |
| W3-03 | Another student's result, a bad id and an unknown id are 404; an admin opening a student's result is 404 | Pass |
| W3-03 | An admin's `/bookmarks` shows none of a student's bookmarks (it showed the student's count before the review fix); the student sees their own two | Pass |
| W3-03 | 360 px: no horizontal scroll, every target 44 px | Pass |
| W3-03 | Independent review (security, correctness, delivery): no critical or high findings; fixed bookmark reads that were not limited to the user (results, practice session, `/bookmarks`), 200-id lookups that made 8 KB request URLs (now groups of 50), a chosen option removed later (the review says so), unnamed bookmark buttons | Pass |

Not covered: a test of 200 questions in the browser (the dev data has 18 questions; the grouping is unit-tested: order, group sizes, a failed group fails the read); a screen reader walkthrough; `loading.tsx` (none exists anywhere yet).

### W3-04 Report-a-question and `/admin/reports`

| Criterion | Check | Result |
|---|---|---|
| AC-TEST-08 | A Report button sits next to Bookmark in the practice session, the practice summary and the test results; it opens a form (label, character count) | Pass |
| AC-TEST-08 | An empty reason is refused with "Tell us what is wrong with this question."; exactly 1,000 characters is accepted; the report is stored with its line breaks as LF; the question then shows "You reported this question", also after moving between questions and after a reload | Pass |
| AC-TEST-08 | A second tab opened before the report sends a duplicate: the answer is "already reported", the button shows the reported state, the database holds one report per question | Pass |
| AC-TEST-08 | With the connection cut the text is kept and "Could not reach the server" is shown; it sends after reconnecting; reopening the form after Cancel shows no stale error | Pass |
| AC-TEST-08 | The summary and results pages show the reported state from the database; buttons are named "Report question N" | Pass |
| W3-04 | After an admin resolves or dismisses a report the student can report the same question again (a new open report) | Pass |
| W3-04 | `/admin/reports` (Reports in the menu): open reports oldest first with counts (Open, Resolved, Dismissed), the reason, the reporter's name and date, the question and its subject and chapter, an Edit question link; handled reports say "Resolved by … on …" | Pass |
| W3-04 | Resolve and Dismiss store status, `resolved_by` and `resolved_at`; a stale tab pressing Dismiss on a report that was just resolved sees "This report was already handled." and the first decision stays | Pass |
| W3-04 | A bad status or page in the address falls back to the open list; a page past the end offers the first page; a student opening `/admin/reports` is sent to `/dashboard` | Pass |
| W3-04 | Keyboard: Escape and Cancel return focus to the Report button, a sent report moves focus to the "reported" message | Pass |
| W3-04 | 360 px: no horizontal scroll on the form or the admin list (a 1,000 character reason with no spaces made the list scroll sideways: fixed), every target 44 px | Pass |
| W3-04 | Independent review (security, correctness, delivery): no critical or high findings; fixed the "already handled" message vanishing with the row, long reasons not wrapping, focus and announcements in the form, a stale error on reopen, an empty reporter name, ordering of handled reports | Pass |

Not covered: a screen reader walkthrough; the RLS proof was not extended (no migration; its existing checks cover the insert, duplicate, status and update rules); flooding (RISK-23).

### W3-05 Student dashboard

| Criterion | Check | Result |
|---|---|---|
| AC-TEST-09 | The numbers match figures computed separately from the raw rows: a student with a finished practice session, a finished test and a running practice session shows 5 attempted, 3 correct, 2 incorrect, accuracy 60%, overall progress 22.2% (4 of 18), Mathematics 4 of 6; the running session is left out | Pass |
| AC-TEST-09 | Subscription: "Active until 6 Dec 2026" with Practice and Take a test; a plan that ended shows "Your plan ended on 3 Nov 2026" with See the plans and the student's numbers still shown; a student who never had a plan shows "You do not have a plan yet"; a cancelled plan still in date shows "Your plan is not active" | Pass |
| AC-TEST-09 | Recent tests (title, date, correct of total, accuracy, Result link to `/results/[id]`), the performance history (last ten finished sessions, newest first, an accuracy bar with the figure as text; a test opens its result, a practice session its summary), the bookmark count and link | Pass |
| AC-TEST-09 | A student with nothing done shows zeros and friendly empty states; an admin sees only their own figures although other students have attempts | Pass |
| AC-TEST-05 | A timed test abandoned in a closed browser is finished and counted when the dashboard is the first page opened after its deadline (1 right, 1 wrong, 50%, in recent tests and history); the database shows it expired and judged | Pass |
| W3-05 | 360 px and 768 px: no horizontal scroll; the Result and Open links and the test title links on `/tests` are 44 px (they were not: fixed) | Pass |
| AC-QA-02 | RLS proof (308 checks, 16 new in migration 10 plus 3 added after review): the grant and a call as a student, exact figures (running attempts, skipped questions, other students, drafts, retired chapters, repeated answers and unjudged answers), the exact question-bank total, the subject list and its order, four subscription states plus a plan that has not started and a renewal. Seventeen deliberate weaknesses of the function each make it fail (one more is equivalent only without an unjudged answer, which the proof now has) | Pass |
| W3-05 | Independent review (security, correctness, delivery): no critical or high findings; fixed a test left open not counted until another page was opened, a cancelled plan shown as "ended" on a future date, 99.97% shown as 100%, weak proof checks | Pass |

Not covered: a student with thousands of attempts (query time; RISK-24); a screen reader walkthrough; the charts are bars and text, there is no chart library.

### W3-06 Demo preparation (dry run, 2026-11-06)

| Criterion | Check | Result |
|---|---|---|
| W3-06 | `scripts/demo-accounts.mjs create` without `--yes` prints the project and stops (exit 2); with `--yes` it makes the admin, two students with a plan, two published demo tests and the first student's history; running it again resets everything with new passwords; `remove` deletes the accounts, the demo tests and the imported demo questions and leaves the database at its baseline | Pass |
| W3-06 | The first student's dashboard shows real figures (attempted, correct, incorrect, accuracy, progress, a recent test, the history, two bookmarks); the admin sees the open report and the two demo tests with their matching counts | Pass |
| W3-06 | The sample upload `docs/demo-import.csv`: the preview says "6 rows read: 5 ready to import, 1 row with problems" and names the unknown chapter; the import adds five questions ("Imported 5 questions. 1 row with problems was skipped."); the list search finds them; `remove` deletes exactly those five | Pass |
| W3-06 | The production build (`npm run build && npm start`) in Chromium: login works, the session survives a reload and five page changes, a page loads in about 1.5 s | Pass |
| W3-06 | Links on the home page: the six footer pages (Terms, Privacy, Refund and Cancellation, Disclaimer, Contact, Copyright) return 404, and for a logged-in student the pricing buttons lead to `/subscribe`, which does not exist: both are in the guide's "Not built yet" and rules of the room | Known gap |
| W3-06 | Independent review (script safety and correctness; guide accuracy against the code): no high findings; fixed the missing project check before acting, users beyond the first 1,000, unchecked delete errors, a small bank making `create` fail halfway, and the guide's hidden dependencies on the sample data, the rehearsal spoiling the live import, the browser, the login step and several names | Pass |

Not covered: the walkthrough on the owner's own machine and browser (rehearse it the day before), the real `.xlsx` from the client (not received), Safari.

### W3-07 Browser test suite (2026-11-11)

| Criterion | Check | Result |
|---|---|---|
| W3-07 | `npm run test:e2e`: 32 tests in 4 spec files (auth 6, device lock 9, practice 7, timed tests 10); the first 30 passed twice in a row (5.4 and 5.7 minutes), and after the RISK-25 fix the full suite passed (5.6 minutes) and the device-lock spec again on the final code after the build and server start; the development database is back to its baseline after each run (no users, no `E2E` subjects, 18 questions, no attempts, payments or subscriptions) | Pass |
| AC-AUTH-02, 05 to 08 | Sign-in and out; one message for a wrong password and an unknown address; every protected area sends a visitor who is not logged in to log in; a student cannot open `/admin`, an admin can; a reset link sets a new password, works once, the old password stops working | Pass |
| AC-AUTH-08 (section 10.3) | The device lock matrix: second login signs the first device out on its next page and the second keeps working; the newest login always wins also after logout and login; several tabs are one device; a deleted device cookie signs out; an admin on two browsers; a password reset ends open sessions; the notice shows when a Server Action finds the device replaced | Pass |
| AC-TEST-02, 08 | Practice: Check shows the explanation of that question only, skip and come back, the summary (1 right, 1 wrong, 1 skipped, accuracy 50%), bookmarks kept and listed, a dropped connection shown inline and recovered, a report validated and saved once with a duplicate from a second tab answered as reported, an ended plan stopped, the dashboard counting a finished session | Pass |
| AC-TEST-03 to 07 | Timed tests: the clock and a refresh that resumes; the five navigator states against the database; autosave with the connection down ("Not saved", then stored); a final submit that carries an answer whose saves keep failing; a submit in one tab finishes the other with no stored late answer; one test at a time; the time running out hands the test in; a test left past its deadline is finished and judged on return; a plan ending mid-test does not stop it; another student gets 404 | Pass |
| AC-TEST-07 | The leak audit looks for the marker of every explanation in the page, the documents and every server-action response: none before an answer (practice) or before the submit (test), only the answered question's after, all after the end (the positive control); the result page of a running test sends the student back without the key | Pass |
| W3-07 | Five protections broken on purpose in the app, each made the suite fail: the device check, explanations sent with the practice page (both guards removed: removing one proves nothing), the final submit's carried answers, the autosave retry, the result of a running test. The sources were restored (no difference from `HEAD`) | Pass |
| RISK-25 | A student signed out by a Server Action sees the notice, but the address bar stays `/auth/signout` and logging in again from there posts to a route that answers only GET (405, "Something went wrong"; a reload recovers). Found by the suite; fixed in `requireUser()` (a Server Action signs the broken session out in place and goes straight to `/login`). The login-again test passes, and fails when the fix is switched off | Pass (was Fail) |
| W3-07 | Independent review (safety and reliability; delivery and documentation): no blocking findings; fixed a sweep that matched by name alone and could delete the data of a run still going, one failure stopping the sweep or leaving data behind, a two-tab test that could not prove the late answer was refused, README claims about the sign-in count and about what a trace records | Pass |

### W4-01 Plans page (2026-11-11)

| Criterion | Check | Result |
|---|---|---|
| W4-01 | `e2e/subscribe.spec.ts`, 6 tests (25 seconds): a visitor who is not logged in is sent to `/login?next=/subscribe`; a student without a plan sees every active plan with its price and "You do not have a plan yet", the line that payments are not open, and every Buy button disabled; an active plan shows "Active until <date>"; an ended plan shows "Your plan ended on <date>" and still lists the plans; the plan prompt of `/practice` leads to `/subscribe`; an admin sees only "Admin accounts do not buy plans" and a link back to the console, with no Buy button | Pass |
| W4-01 | Looked at in a browser at 360 and 1280 px (screenshots read): the plans stack in one column on a phone and sit in two columns on a laptop (three plans leave one card alone in the second row, accepted); the disabled Buy is grey | Pass |
| W4-01 | Two protections broken on purpose (the disabled Buy, the admin branch), each made the suite fail; the date rule in `summariseSubscription` broken twice (the status check, the start check), each made unit tests fail. Sources restored (no difference from `HEAD`) | Pass |
| W4-01 | Independent review (one reviewer with four lenses: the rule against the SQL, data access, tests, UI and project rules; no builds or database): no blocking findings. Two minor findings, both confirmed and fixed: Node prints "Sept" for September, so the date patterns in the spec would have failed falsely that month (now three or four letters); the four Buy buttons had the same accessible name (each is now "Buy <plan name>", asserted per plan) | Pass |

### Client question file through the bulk upload (2026-11-11, DEC-57)

| Criterion | Check | Result |
|---|---|---|
| AC-ADM-04 | The client's first file, converted to the template's columns (the original is refused: no subject column, other header names), uploaded as `.xlsx` in the admin console in a real browser: 100 rows read, 100 ready, 0 problems; after confirming, 100 questions are stored in the new subject (20 hard, as in the file) and one question read back in the editor has the file's text, four options, correct option C and explanation | Pass |
| AC-ADM-04 | Not shown by this check: a file saved from Excel itself (the client's file was generated, with no shared-strings part), and the importer with the client's own headers (OQ-21) | Open |

### Production guard for the browser suite (2026-11-11, DEC-58)

| Criterion | Check | Result |
|---|---|---|
| DEC-58 | 10 unit tests on the check (unset, blank, the right project, other projects, names that only start or end alike, hosts that merely contain the name, userinfo, local and custom addresses, a missing or invalid address, a full address in place of the reference, no value repeated in the message). Against the real suite: a wrong `E2E_PROJECT_REF` stops `npx playwright test` at once with no build; the right one and none list the same 32 tests in 4 files | Pass |
| DEC-58 | Broken on purpose: the host pattern's end anchor, whole-label equality, the guard switched off (unit tests fail); both wiring calls removed (a wrong reference is no longer refused). Sources restored. Independent review: no blocking findings; documented limits: a server already on port 3000 is not checked, and a blank or misspelled name turns the guard off | Pass |

### W4-02 Payments: create-order, verify, Buy button (2026-11-11, DEC-59)

| Criterion | Check | Result |
|---|---|---|
| AC-PAY-04 | `e2e/payments.spec.ts`, with made-up Razorpay keys (the app and the suite share one environment): a changed signature, a signature made with another secret and another order's signature each give 400 and leave the order `created` with no subscription; ids with a pipe, spaces or punctuation and malformed signatures give 400 | Pass |
| AC-PAY-01 (route half), AC-PAY-07 | A good signature gives 200 with the end date, marks the order paid with its payment id and makes one subscription of the plan's length; a repeat gives the same answer and still one subscription; a student with an active plan who buys gets the old end date plus the plan's length (two subscriptions) | Pass |
| AC-PAY-05 | The create-order body is reduced to the plan id (unit tests: an amount, currency, duration or user in the body is dropped); the amount written to `payments` is the plan's price. With the owner's real test-mode keys (2026-11-11) the browser test asks Razorpay for a real order with a body that carries `amount: 1`, `currency: USD` and `duration_days: 9999`: the response, our `payments` row and the order read back from Razorpay's API all have the plan's price in INR, and the receipt is our row id; nothing is active afterwards. Run seven times: it passed six times; the first run failed once with a 502 (a transient gateway failure that returned in about a second; the cause was not logged, so the route now logs the error name and network code, and the test retries once on 502). Breaking the amount sent to Razorpay (price plus 100 paise) made it fail | Pass |
| AC-PAY-06 | Closing Checkout (it asserts Checkout opened for that order), a failed payment and an error from create-order each leave the order `created`, no subscription and Buy usable | Pass |
| Access | A visitor gets 401 and an admin 403 from both routes, a body not sent as JSON 415, an invalid body 400; another student's order and an order nobody made are 404 and change nothing; a refunded order gives 409 | Pass |
| Concurrency | Five requests at once for one order make one subscription with one end date; six orders of one student paid at once are stacked one plan length apart. **These do not reliably detect a missing lock** (with either lock removed they still passed). The locks were proven by holding one transaction open (`select activate_payment(...); select pg_sleep(5)`) and starting a second session meanwhile: with the locks, the second request for one order answers `already_active` and two orders of one student end exactly 30 days apart; without the row lock the second request fails with 23505; without the per-user lock the two plans overlap (ends 1.3 seconds apart, one plan length lost) | Pass |
| Review finding | The same two-session method reproduced a race the correctness review found: with `now()` (the start of the transaction) a purchase that began before another's commit missed that plan and overlapped it (B started 3.2 s before A and ended on the same date). Fixed in migration 12 (`clock_timestamp()` after the lock): B ends exactly 30.00 days after A | Pass |
| Buy button | With a stand-in for Checkout: pay, then the page says the plan is active until a date and the plan line updates; Try again after a 503 and after a reply lost after the server finished repeats the confirmation without a second subscription; signed out after paying shows the payment id and a Log in again button; a dismissal reported after a payment does not re-enable Buy; Enter on Buy while activating does not start a second order; only the plan id is sent to create-order | Pass |
| RLS proof | 308 to 341 checks for `activate_payment`: closed to a student, an admin JWT and a visitor (grants and calls), bad input (22023), an unknown order, a wrong amount or currency, the first purchase, a replay and a second payment id, a renewal, an ended, a cancelled and a not-yet-started plan, the 90 day plan, a failed order paid on a retry, a refunded order refused, a payment id used twice (23505, undone), events (recorded with the activation, duplicate, second event, unknown order, wrong amount, rolled back with a failed activation). Run twice. Nine variants of the function (renewal base ignored, cancelled plan counted, amount unchecked, refund allowed, idempotence removed, duplicate event undetected, unknown order unreported, plan length ignored, granted to users) each made the proof fail | Pass |
| App and client | Broken on purpose, each made a browser test fail: the ownership check, the signature check, the admin check, the JSON content-type rule, handling of Checkout closing, the Try again button, the signed-out branch, the guard on a dismissal after payment, the guard on starting Buy while busy | Pass |
| W4-02 | Independent review (security; correctness and robustness; delivery quality): no way found to get a plan without paying, to touch another student's order or to make the server trust a browser amount. Fixed: the `now()` race above; a signed-out student left with a stuck button and no payment id; a dismissal after a payment re-enabling Buy; "You have not been charged" on a failed attempt; Razorpay 4xx answers reported as an outage; focus dropped when Buy is busy; a stale comment in `env.ts`; tests that could not fail (closing Checkout, the lost reply). Recorded as risks or questions: RISK-26, OQ-22, OQ-23 | Pass |
| AC-PAY-01 | One test-mode payment made by hand by the owner through the real Checkout widget and the real Razorpay API (2026-11-11), on a demo student who already had a plan (so a renewal): **reported successful by the owner**; not observed by the assistant, and the details (which plan, the end date shown) were not recorded. Until W4-03, payments must not be switched on in production (RISK-26) | Pass (owner's report) |

### W4-03 Razorpay webhook and failure recording (2026-11-11, DEC-60)

| Criterion | Check | Result |
|---|---|---|
| AC-PAY-04 | `e2e/webhook.spec.ts`, 21 tests, with a made-up webhook secret in the shell and the owner's real Razorpay test keys: a missing, empty, malformed, bit-flipped, wrong-secret, API-key-secret and another-body signature each give 400 and write nothing (no subscription, no event row); the same JSON re-spaced does not verify (the signature covers the raw bytes); a checkout signature is not a webhook signature; a missing or odd event id and JSON that does not parse give 400, a 300 KB body 413, a GET 405 | Pass |
| AC-PAY-02 | `payment.captured`, and `order.paid` as the only event, activate the plan with no browser: the order is paid with its payment id, one subscription of the plan's length, and the event is kept with its ids, amount and status and none of the payer's email, phone number or UPI id (they were in the body sent) | Pass |
| AC-PAY-03 | The same event twice gives `duplicate_event`, the same end date, one subscription and one event row; `order.paid` after `payment.captured` (another event id) gives `already_active`; the verify route after the webhook and the webhook after the verify route each change nothing; five deliveries of one event at once make one subscription; a webhook and a verify at once make one subscription | Pass |
| AC-PAY-07 | A student with a plan whose payment arrives by webhook gets the plan's length added to the end date | Pass |
| Refusals | A wrong amount or currency (three variants) is answered 200 as `amount_mismatch`, activates nothing and is recorded; an unknown order is answered 200 and recorded; a refunded order is `not_payable`; an authorised-but-not-captured payment and the events `payment.authorized`, `refund.created` and `order.created` are answered `not_handled` and not recorded | Pass |
| Failures | `payment.failed` marks a created order failed and a later capture on the same order still activates it; the same failure twice, and a failure for an unknown order, are answered 200 and recorded once; a failure that arrives after the capture leaves the order paid | Pass |
| RLS proof | 341 to 361 checks for `record_payment_failure`: closed to a student, an admin JWT and a visitor (grants and calls), bad input (22023) with no event left, an unknown order (event kept), a created order marked failed with no payment id, paid date or subscription, a duplicate event, a second event for a failed order, a late failure for a paid, a captured-after and a refunded order left alone, a failed order paid on a retry. Run twice. Seven variants of the function (a late failure undoes a paid order, duplicates undetected, unknown order unreported, nothing marked failed, the failed payment's id stored, the event not recorded, granted to users) each made the proof fail | Pass |
| App and logic | Broken on purpose, each made a browser test fail: the signature check, a signature over re-serialised JSON, the amount not passed to the activation, the event id not passed, **both** size guards (one alone proves nothing: the body is also measured while reading), the whole payload kept in `payment_events`, the route's answer for an unhandled event, `order.paid` handling | Pass |
| Simultaneous deliveries | Proven by holding one transaction open (`select activate_payment(...); select pg_sleep(5)`) and starting a second session meanwhile: the same event id gives `duplicate_event` (one subscription, one event row); another event id for the same order waits for the lock and gives `already_active` (one subscription, two event rows). The browser tests for deliveries at the same moment check the outcome and do not reliably detect a missing lock | Pass |
| W4-03 | Independent review (security; correctness and robustness; delivery quality): no way found to forge, replay, reorder or tamper with a delivery so that it activates, extends, fails or un-pays a plan. Fixed: a captured payment whose payload could not be parsed was answered 200 and logged nowhere (now logged by event name); the route's `ignored` and the SQL function's `ignored` were the same word (the route now says `not_handled`); an amount outside the integer column would make every retry fail (now ignored); the size cap did not bound a chunked body (now read as a capped stream, unit-tested with an endless stream); a dead array and a stale comment in the spec; three browser cases the reviewers named. Recorded: RISK-27, OQ-24 | Pass |
| A real delivery | **Not verified: a real delivery from Razorpay.** The suite signs its own bodies and the payload shapes come from Razorpay's documentation. It needs the webhook created in the Razorpay dashboard (OQ-24) and one real test payment watched arriving | Open |

### W4-04 Subscription gating end to end (2026-11-11, DEC-61)

| Criterion | Check | Result |
|---|---|---|
| AC-TEST-01, DEC-11 | `e2e/gating.spec.ts`, 22 tests, one student and two sign-ins (the browser and the student's own API client, so RLS applies). For an active plan and five ways of not having one (no plan; ended by its date with the flag still active; cancelled but in date; not started; flag expired but in date): `has_active_subscription`, `current_user_has_active_subscription`, `start_practice_attempt` and `start_test_attempt` (42501 unless active), question text read as the student (all six with a plan, none without, the read itself not an error) and the answer key (closed to every student; the key exists, read as admin) | Pass |
| AC-TEST-01 | Practice, tests, a single test and bookmarks show the prompt in each of the five states and the active plan lets the same pages in (the control, including `/tests`); a plan that ends while the page is open: pressing Start gives the message and starts nothing | Pass |
| AC-TEST-09 | The dashboard keeps the student's numbers (one finished session) and offers the plans for all five states, with the right wording each time (none, ended on a date, not active) | Pass |
| OQ-20 | A bookmark is kept in the database when the plan ends, the page says so and hides the question, and it is back after renewing | Pass |
| Practice | An open session cannot be answered after the plan ends (42501, nothing stored), carries on after renewing, and can be finished meanwhile (counts only) | Pass |
| DEC-11 | Access ends by the clock alone: a plan with 15 seconds left stops giving access, and the stored status is still `active` (nothing ran); a plan that starts later gives access when its date arrives; cancelling ends access at once; buying after a plan ended restores access and counts from now, not from the old end date (AC-PAY-07; skips visibly without Razorpay keys) | Pass |
| DEC-61 | **Two gaps found by the audit and fixed.** A finished test's review was readable at `/results/<id>` after the plan ended; now the counts stay and the review is hidden and not read (owner's choice). The practice session page sent the keys of answered questions when no question could be read; now it does not. Both are checked by leak audits over every response the browser receives, each with a positive control (with an active plan the explanation markers are there) | Pass |
| Mutation checks | Broken on purpose, each made tests fail: the three SQL gates (`start_practice_attempt`, `start_test_attempt`, `record_practice_answer`), the three conditions of the date rule (status, start, end), `current_user_has_active_subscription` forced true, the questions RLS clause (all in the dev project, restored after each and checked with the RLS proof), the four page prompts, the results review gate, the practice key fix (sources restored, no difference from `HEAD`) | Pass |
| W4-04 | Independent review (test validity; a gap audit of the product): no way found to start a practice session or test, check a practice answer or read question text or the key through the API without an active plan; the date rule is identical in SQL and TypeScript. Test fixes: the 5 second tests now have a 15 second margin and a 60 second poll, errors of the denied reads are asserted, the key has a positive control, an `every` that passed on an empty list, the dashboard wording for all five shapes, a control for `/tests`. Recorded: RISK-28 | Pass |
| Already covered elsewhere | A timed test running when the plan ends finishes (`e2e/test-engine.spec.ts`); buying while subscribed extends the end date (`e2e/payments.spec.ts`, `e2e/webhook.spec.ts`) | Pass |

### Admin landing and student header (2026-11-12, DEC-63)

| Criterion | Check | Result |
|---|---|---|
| DEC-63 | `e2e/navigation.spec.ts`, 6 tests: an admin who logs in lands on `/admin` and a student on `/dashboard`; an admin who opens `/dashboard` is sent to `/admin` and never sees "You do not have a plan yet"; on `/practice`, `/tests`, `/bookmarks` and `/subscribe` an admin's header has an "Admin console" link to `/admin` and no Plans link, and the link works; a student's header has Plans and no admin link, and Plans reaches the plans page ("Active until", "Available plans") while the plan is running; a `next` destination still wins over the home page (`/login?next=/subscribe`); the page does not scroll sideways at 320, 360, 375 and 390 px for either role | Pass |
| DEC-63 | Pure logic: `homePath` and its use as the fallback of `safeNextPath` (a safe `next` wins; off-site, `//host`, empty and `/auth/signout` fall back to the role's home); 2 new unit tests (468 in all) | Pass |
| Mutation checks | Broken on purpose, each made the suite fail: the login home and the dashboard redirect removed together (one alone proves nothing: each covers the other), the dashboard redirect alone, the Admin console link, Plans shown to admins, the Plans link removed, the admin link shown to students, the nav's `flex-wrap` (measured first: without it the page was 376 px wide at 320 to 375 px for a student and 392 px for an admin). The width test was first run alone and failed for the wrong reason (no session: the tests share logins and must run as a file); rerun as a file, only that test failed | Pass |
| Independent review | No blocking finding: `next` handling unchanged and unit-tested, the role is read from the same column as `requireUser()`, no authorisation depends on a link, every redirect hop traced for an admin and a student (no loop, no flash). Fixed: the header overflow, a "Dashboard" link that only bounced admins, a stale comment in the signout route, a note that the spec's tests run in order | Pass |
| Seen once | One run of the first version of this spec failed in the student test with the student's page on the login page (session lost between tests) while running against the owner's `next dev` server; 6 further runs of the same spec passed. Not explained; if it recurs, look at the dev-server session refresh before the code | Open |

### Admin students, subscriptions and the mobile-number change (2026-11-12, DEC-64)

| Criterion | Check | Result |
|---|---|---|
| AC-ADM-06 | `e2e/admin-people.spec.ts`, 15 tests, one admin, one student and a tag in the address of 5 fixture students (none, active, ended by date, cancelled in date, not started) and 27 more for paging: the students list shows each one's email, mobile and joined date with the right state (`No plan`, `Active until`, `Not active (last ended ...)` for the ended one and `Not active (end date ...)` for the two whose end date is ahead); the admin is never listed; the count line is exact (5 students match) | Pass |
| AC-ADM-06 | Subscriptions: the Active filter holds the active plan with its student, plan, dates and order (every page of the list is read) and none of the other four; Not active holds the others with the reason (`ended`, `cancelled`, `not started yet`) and not the active one; All holds all four; a filter that is not known shows All | Pass |
| Search | By email, by name (any case), by mobile typed as ten digits, with a space, or with +91; no match says so; a `%` does not list everyone; an address with `page=abc`, `-3`, `1e3` or a blank search still shows a list | Pass |
| Paging | 27 matches: 25 on the first page, "Page 1 of 2 (25 per page)", Next keeps the search and shows 2, Previous returns, page 99 says there are no students on it and links to the first page | Pass |
| OQ-18 | A new number typed with a space is saved as +91 and ten digits, the list shows it and nobody else changed; an empty entry releases the number ("No mobile number") and another student takes it at once; a number another account holds ("Another account already has this number") and "12345" are refused with nothing changed | Pass |
| Access | A student is sent to the dashboard from both lists; a visitor to log in; the student's own session calling the three functions through the API is refused (42501) and a mobile number is not changed; **the admin's own captured form request, sent again with the student's session, changes nothing, and sent again with the admin's session does (the control)** | Pass |
| Phone | Neither list scrolls sideways at 360 px | Pass |
| RLS proof | 361 to 418 checks: the three functions closed to a student, an admin JWT and a visitor (grants and calls); the five states, newest first, with email, mobile and the right end dates; the admin not listed; paging 2, 2, 1 and a page past the end; search by name, email and mobile however typed, no search and a blank one listing every student, `%` and `_` as plain characters (against counts taken as the owner); bad limit, offset and search length (22023); the subscription totals against direct counts for all, active and ended; every page of the active and ended lists; the order and the pages as slices of one list; **the exact fields each list returns**; set, release, reassign to a released number, a taken number (23505), three malformed numbers (23514), an admin's row and an unknown id (P0002). Run twice | Pass |
| Mutation checks | Broken on purpose, each made the proof fail: admins listed, a cancelled plan counted active, `%` as a wildcard, oldest first, limit not validated, the ended filter returning everything, the start date ignored, an admin's mobile changeable, a grant to users, an extra field returned by either list. Each made the browser suite fail: the role check of the action (only the replay test), of both pages and the layout together (only the access test), the search ignored, the page offset wrong, the filter ignored, the state text, the mobile not normalised, the menu entries, the reason text, a future end date called a last end | Pass |
| W4-05 | Independent review (security; correctness and robustness; delivery quality): no blocking finding; the grants, `search_path`, the unconditional role check, no number or email in any log, and no effect of a mobile change on login, password reset or the device lock were confirmed. Fixed: a huge page number made the list throw (capped), a missing mobile field was read as a release (now refused), "last ended" for a future date, no reason shown for a plan that is not active, a null email would have broken the lists, an order id labelled "Payment", a weak "not found" check (every page is read now), the replay test without a control, slow batched cleanup, and the proof now asserts the exact fields. Recorded: RISK-29, OQ-25 | Pass |

### Admin dashboard and test-performance view (2026-11-12, DEC-65, DEC-66)

| Criterion | Check | Result |
|---|---|---|
| AC-ADM-07 | `e2e/admin-dashboard.spec.ts`, 6 tests: every tile on `/admin` (registered users, paid users, active subscriptions, revenue, questions attempted, average accuracy) equals a query written another way in the test (students, paid payments joined to students, plans running now, sums, counts of answers), the function returns the same values as those queries, and every test the function lists has a card on the page | Pass |
| AC-PAY-08 | A paid payment adds its price to revenue and one paid user; a created and a refunded payment add nothing; a student with a paid payment and an ended plan is a paid user and not an active one (the two tiles differ) | Pass |
| Tests | One finished attempt (1 right, 1 wrong, 1 skipped) moves answered by 2, correct by 1 and incorrect by 1; a test another student started and left running moves nothing; the test's card says "1 attempt", "Average marks 3 of 12" (since DEC-80; it was "Average score 33.3%") and an average time; a test nobody took says "No attempts yet" with no averages | Pass |
| Access | A student's own session calling `admin_dashboard_stats` through the API is refused (42501); a student opening `/admin` is sent away | Pass |
| Phone | The overview does not scroll sideways at 360 px | Pass |
| RLS proof | 418 to 437 checks: the function closed to a student, an admin JWT and a visitor; a before and after measurement with fixtures against direct queries for every figure (registered +4, paid +2, active +1, revenue +2300, answered +9, correct +4, incorrect +5, attempts per test +5); the exact field lists; an admin holding a plan and a payment not counted as a student; a 99.95 average shown as 99.9 and a 100 average shown as 100 | Pass |
| Mutation checks | SQL: 12 variants of the function (migration 15) were each caught by the proof; **not repeated variant by variant on migration 16** (its new rules are covered by the checks added for them: an admin holding a plan and a payment, a 99.95 average, a 100 average). Browser, each made the suite fail: the revenue figure, the accuracy, the average score showing seconds, and the role check of the page and the layout together (`e2e/auth.spec.ts`); the active tile showing the paid figure and a dropped test card first **passed** (gaps in the spec), the spec was strengthened (a paid user with an ended plan; the card count against the function's list) and both are now caught | Pass |
| Average marks (DEC-80, 2026-12-15) | Migration 24: the function returns the average correct, incorrect and question counts per test and the page words them as marks ("212.5 of 500"). Unit tests of `averageMarksText` (the rule, the mean of marks and not of percentages, negative marks, one decimal, the dash); the proof's dashboard block checks the three fields for the three-attempt test (1, 1.3333, 3), the untaken test (null) and the two one-attempt tests; five wrong versions of the function (correct and incorrect swapped, questions read from the wrong column, a whole-number rounding, expired attempts left out, max for avg) were each refused; `e2e/admin-dashboard.spec.ts` 6 of 6 against a production build. **Not verified:** a test whose finished attempts have different lengths (the "of" figure is then a mean), by a fixture | Pass |
| W4-06 | Independent review (3 lenses): confirmed and fixed: paid and active counted admins (the proof's direct query disagreed with the function), three scans of the answers (now one), a 99.96 average shown as 100, a test id check that rejected valid ids, no note when more than 200 tests, no error page for the admin area, tiles with a note outside the value markup, labels that did not match AC-ADM-07, a spec test that depended on the one before it. Recorded, not changed: RISK-30 (the abandoned-test lag, no cache, a refunded-only payer) | Pass |

### Static pages (2026-11-12, DEC-67)

| Criterion | Check | Result |
|---|---|---|
| AC-STATIC-01 | `e2e/static-pages.spec.ts`, 8 tests: each of the six footer links on the homepage (counted: exactly six) leads to its page with its own heading, a visible template-text notice, the header, the footer and at least one section, as a visitor; a footer link on a page leads to another page; a signed-in student and a signed-in admin open all six and stay signed in (the header's Dashboard and Admin links are the control); a missing page is still a 404 with no notice | Pass |
| Content | `src/content/legal.test.ts`, 10 tests (three read the code: no analytics dependency, no browser storage and no outside host but Razorpay in `src`, the cookie flags and the device cookie's 13 months; one checks a page file exists for every page): every footer link has a page under the same name and the other way round; no empty block; the notice says template text and not reviewed legal advice; no email address, phone number or web address in any page; the contact details are four placeholders; the refund page has no number of days and no automatic refund and says refunds are not automatic and do not by themselves end access; the privacy and terms text keeps the facts DEC-67 lists (one device, Razorpay, what is stored, no analytics, Razorpay may set cookies, no self-service deletion) and names no data region or retention period | Pass |
| Phone | None of the six pages scrolls sideways at 320, 360 and 390 px | Pass |
| Mutation checks | Broken on purpose, each failed a test: a footer link pointing elsewhere, the notice removed, a real email in the contact details, "within 5 days" in the refund text, a 600 px minimum width, a page that renders no heading, a page title that no longer matches its footer link. After the review fixes, 13 more breaks of the code-level and content guards each failed a unit test (an analytics dependency, `localStorage`, an outside host, the payment number said to be shown after paying, a spaced phone number, a `www` address, a bare domain, a placeholder with a real value, a nested placeholder, the device cookie's lifetime, both cookies' httpOnly flag, a page file showing another page's text). The whole browser suite then passed 116 of 116 (2026-11-12, dev server, webhook spec not run) | Pass |
| Text against the code | Each statement was checked against the code before it was written (payment by Razorpay Checkout only, one-time plan with no renewal charge, renewal extends the end date, what is stored and what the webhook log leaves out, the two cookies, no analytics, one device, no profile editing, which access needs a plan); the list is in DEC-67 | Checked by the author, then by an independent content review (the next row) |
| Independent review (3 lenses) | Code and tests: no blocking finding; confirmed and fixed: a test that pinned wording and not code (now it also reads the code), weak phone and web-address guards, no check that each page file exists, visitor tests depending on the two logins (now their own `describe`); not confirmed: a 320 px overflow of the visitor header (the phone test passes at 320, 360 and 390 px). Content against the code: six statements were wrong or overstated and are fixed (an account-creation consent that does not exist, the payment id said to be shown after paying, the Report button in a running test, admins reading answers, refunds read as offered, timed-out tests closing only when the student returns) and eight omissions added (ended device records, the sign-in provider's copy, the payment log, an order per Buy click, payment records kept, admin views of reports, the marking rule, the unverified sign-up rule). Delivery: a stale AC row, a dangling reference, OQ-23, the document header and the notice wording are fixed. Both open questions it raised were settled on 2026-11-14 (next section) | Fixed, re-tested |

### Terms box at registration and the contact links (2026-11-14, DEC-68)

| Criterion | Check | Result |
|---|---|---|
| OQ-26 | `e2e/auth.spec.ts`, one new test (no account is created): the register form links "Terms & Conditions" to `/terms` and "Privacy Policy" to `/privacy`, both in a new tab; with every field valid and the box unticked the form is refused on the box alone (its message shows, the box is marked invalid, no "Check your email", no email error); with the box ticked and the email wrong, the email is refused and the box message is gone, which proves the server reads the box | Pass (the box also stays ticked after another field fails) |
| OQ-26 | `src/lib/validation/auth.test.ts`: a ticked box (`on`) passes; missing, empty, `off`, `true` and `ON` are each refused with a message on the box; the box is reported together with other errors | Pass |
| OQ-23 | `e2e/payments.spec.ts`: after a confirmation the server refuses (409) and after being signed out following a payment, the message shows the payment id and "contact us" links to `/contact`; nothing is repeated | Pass |
| Mutation checks | Each failed a test: the box left out of the schema, the box not read by the action, any value accepted (caught by the unit tests only: a browser can only send `on`), a link to the privacy page broken, the new-tab attribute removed, each of the two contact links broken, the payment id dropped from the refused-confirmation message | Pass |
| Not verified | A successful registration through the form (it would create an account and send an email; the suite never does this), so the ticked-box path to a created account is covered by the schema tests and by the "ticked, email wrong" test, not end to end; that the box is usable with a screen reader or in Safari; that acceptance is recorded (it is not, OQ-27); that Supabase's own sign-up endpoint is closed to a direct call (the box is checked in the action only; W5-04 and W5-05 check the project settings) | Not done |

Not covered by the suite (as of Week 4; the admin console, the dashboard, the upload and a phone-sized pass of every page were added in W5-02, see the end of this file): registration with a real mailbox, Safari, the real `.xlsx`.

## Week 5 QA pass (W5-02), 2026-11-14 (DEC-69)

How it was done: every acceptance criterion of section 18 was walked against the committed evidence; where the only evidence was a manual run from Weeks 1 to 3 (never repeated after later changes to shared pages), a committed browser spec was written, broken on purpose, and fixed or recorded. The numbers: 524 unit tests in 35 files; the RLS proof, 437 checks, passed twice; the browser suite lists 202 tests in 18 files and the whole of it except the webhook spec (21 tests, which needs `RAZORPAY_WEBHOOK_SECRET`) passed, 181 of 181 in 18.4 minutes against the owner's dev server (2026-11-14, after the product fixes below); the five specs changed after that run were run again together, 58 of 58, and the three changed after that (results, admin upload, homepage) again, 33 of 33 (**the whole suite was not run once more after the last of these test edits; no product code changed after the full run**); the checks in a clean clone of this branch passed (AC-QA-04, below).

### Evidence for each acceptance criterion

| Criterion | Committed test | Other evidence |
|---|---|---|
| AC-AUTH-01 | `auth.spec.ts` (bad input, the terms box, the student details), `auth.test.ts` | Manual W1 (duplicate mobile, a stale unconfirmed sign-up, an undeliverable address). **A successful registration through the form is not in the suite** (it makes an account and sends mail) |
| AC-AUTH-02, 03 | `verification.spec.ts` (unverified login, the link, a reused and an invalid link) | Real email delivery not tested (OQ-15); the resend button's answer not exercised (it spends the mail allowance) |
| AC-AUTH-04 | `auth.spec.ts` (reset link), `device-lock.spec.ts` (a reset ends sessions) | Email delivery not tested |
| AC-AUTH-05, 06 | `device-lock.spec.ts`, `auth.spec.ts` | Manual W1 (cookies replayed after logout) |
| AC-AUTH-07 | `auth.spec.ts`, `admin-people.spec.ts`, `admin-import.spec.ts` | |
| AC-AUTH-08 | `verification.spec.ts` (role and mobile of a new profile) | RLS proof |
| AC-HOME-01, 02, 03 | `home.spec.ts`, `phone.spec.ts` | |
| AC-STATIC-01 | `static-pages.spec.ts`, `legal.test.ts` | |
| AC-ADM-01, 02, 05, reports | `admin-content.spec.ts` | |
| AC-ADM-04 | `admin-import.spec.ts`, `src/lib/import` unit tests (real workbooks, zip bombs) | **A file saved from Excel itself has not been tried** |
| AC-ADM-06, 07 | `admin-people.spec.ts`, `admin-dashboard.spec.ts` | RLS proof |
| AC-TEST-01 | `gating.spec.ts` | |
| AC-TEST-02 | `practice.spec.ts` (by subject), `results.spec.ts` (by chapter, by difficulty, random, nothing matching) | |
| AC-TEST-03, 04, 05 | `test-engine.spec.ts` | |
| AC-TEST-06 | `results.spec.ts` | |
| AC-TEST-07 | `practice.spec.ts`, `test-engine.spec.ts` (every response read, marker text) | |
| AC-TEST-08 | `practice.spec.ts`, `results.spec.ts` (from the results) | |
| AC-TEST-09 | `results.spec.ts` (every tile, the overall progress, the progress of the subject, recent tests, history and bookmarks, each against the database), `practice.spec.ts`, `gating.spec.ts` | |
| AC-PAY-01 | `payments.spec.ts` (Checkout replaced by a stand-in) | The owner's one real test payment, not observed |
| AC-PAY-02, 03 | `webhook.spec.ts` | **Not run in the 2026-11-14 full run** (needs the webhook secret); passed on 2026-11-12 in W4-03 |
| AC-PAY-04 to 08 | `payments.spec.ts`, `webhook.spec.ts`, `admin-dashboard.spec.ts`, `gating.spec.ts` | |
| AC-QA-01 | Typecheck, lint, format check, 524 tests and the build each exit 0 at the branch tip, here and in a clean clone (each run on its own, exit code read: an earlier pass through `\| tail` had hidden a lint error in `results.spec.ts`, found by the review and fixed) | CI |
| AC-QA-02 | RLS proof: 437 checks, two runs, both PASS | |
| AC-QA-03 | A scan of every branch and commit for secret-shaped strings (Razorpay live and test keys, Supabase secret keys, JWTs, database URLs, key assignments): none; the only env file ever committed is the template | Patterns only, not a full audit (W5-04). **The client's two spreadsheets** were untracked and in the history of five old branches (`feat/payments-webhook` and `fix/admin-landing-plans-link` locally, `feat/payments-checkout`, `feat/payments-webhook` and `fix/admin-landing-plans-link` on the remote), and not in `main`; **this branch adds them to `docs/` on the owner's instruction (2026-11-15, DEC-70)**: about 22 KB each, generated by openpyxl, no personal names in their metadata |
| AC-QA-04 | A clean clone of the branch, `npm ci`, typecheck, lint, format check, 524 tests and a build with made-up variables all pass | The database steps of the README (project, migrations, seed) were not repeated |

### New specs (W5-02) and what breaking each protection did

| Spec | Tests | Mutation checks |
|---|---|---|
| `admin-content.spec.ts` | 17: subjects (add, refusals with typed values kept, reorder, deactivate and the homepage, rename and the slug, delete blocked or allowed), chapters, the question form (every refusal, values kept, one answer key, edit, delete), test creation and the matching count, reports (resolve, dismiss) | 6 of 6 caught (first Up enabled, a toggle that never deactivates, a blank explanation allowed, a test publishable with too few questions, a dismissal saved as a resolution, the resolver not recorded) |
| `admin-import.spec.ts` | 13: access, the template, a clean file, every kind of row mistake with its spreadsheet row (also after a blank line), only valid rows imported, the same file again, extra columns, seven refused files (empty, header only, missing columns, not UTF-8, a fake workbook, over 5,000 rows, over 5 MB), a phone-width list | 5 of 5 caught (the two limits raised, a repeated question allowed, a stored duplicate allowed, names compared with case); blank lines skipped by the parser caught |
| `home.spec.ts` | 10: sections in order under one h1, the skip link, no sideways scroll at four widths, the FAQ, the phone menu, buttons and header for a visitor, a student and an admin, subjects and plans against the database | 6 of 8 caught; **2 survived**: the page's own `is_active` filter on subjects and on plans, because the RLS policies `subjects_select_active` and `plans_select_active` (`using (is_active)`) hide inactive rows from visitors anyway, so removing one of two guards changes nothing a visitor can see (the RLS proof covers the policies) |
| `verification.spec.ts` | 5 | 3 of 3 caught |
| `results.spec.ts` | 10: practice by chapter, by difficulty, nothing matching, random; a finished test with 3 right, 2 wrong and 1 skipped (every figure differs): score, counts, the review of each question with its state, difficulty, key, answer and explanation, bookmark and report from it, the dashboard against the database, another student refused | 7 of 7 caught, plus 2 of 2 for the assertions strengthened after the review (the Incorrect tile showing the skipped count, a shifted row number) |
| `phone.spec.ts` | 8: every page of the app (33 `page.tsx` files, 28 `check` calls because the six static pages share a loop, with a long question, a test, a result, a report, a bookmark) at 320, 360 and 390 px, the register form with its errors, an answered practice question and the summary, the open admin menu; a last test fails if a `page.tsx` of the app is not in the file | 8 of 8 caught, plus the fixture itself (the long word not applied) caught |

One mutated run also failed an unrelated test (test 15 of the admin content spec, after 1.7 seconds) while the dev server recompiled the mutated file; it passed in every unmutated run.

### Defects found and fixed

| Finding | Fix |
|---|---|
| **A long unbroken word in a question pushed the practice session, the running test, the results review, the practice summary and the bookmarks page sideways on a phone** (1,100 to 1,500 px of overflow). Two causes: text printed without `break-words`, and the options `<fieldset>`, which is as wide as its content unless it has `min-w-0` | `break-words` on stems, options and explanations, `min-w-0` on the two fieldsets; `phone.spec.ts` fails without each (8 mutations) |
| The login, register, forgot password and reset password pages had no `h1` (the title was a styled `div`), so screen-reader heading navigation found nothing | an `h1` inside each card title, no visual change |
| The startup sweep would not have removed subjects and plans that the admin specs create, if a run was killed | the sweep also takes subjects at or above the suite's display order and plans named `E2E ...` (older than an hour only); proved by seeding a stale and a fresh subject and plan: the stale ones went, the fresh ones stayed |

### Recorded, not changed

- **The question form with every field empty** lists seven missing fields but not "Enter option A" and "Enter option B": the rule about the options runs only when the other fields are valid (checked with the schema: the empty form returns seven keys, a form with only the options missing returns the two messages). Nothing can be saved wrongly; the Week 2 note "lists every missing field" was slightly overstated. `admin-content.spec.ts` pins today's behaviour and says so; changing the validation order is a decision for the owner.
- The pages that show admin-authored titles and names (test titles, subject and chapter names) were not given long-word fixtures; the admin question list clips a long stem with `line-clamp` rather than wrapping it.
- Counts of tests and sign-ins: the new specs add about 12 sign-ins to a full run; the run did not hit the sign-in limit (about 30 per 5 minutes per IP, RISK-18).

### Not verified in this pass

Safari and any browser but Chromium; a screen reader; print; a real mailbox (sign-up and reset emails, the resend button); a file saved from Excel; a successful registration through the form; the webhook spec in the 2026-11-14 run; the look of the pages (spacing, readability, contrast) beyond "nothing scrolls sideways" and the checks above; the size of tap targets on every page (only the screens that once had the problem are checked); the production Supabase project (W5-05).

## Security review (W5-04), 2026-11-16 and 17 (DEC-71)

The full record, with how each check was run, is `docs/SECURITY_REVIEW.md`. In short:

| Criterion | Check | Result |
|---|---|---|
| AC-QA-02 | Live queries against the development project: 15 of 15 tables with RLS, no view, bucket or realtime table; grants and column grants as section 9 says; 24 functions, none open to `anon`, `authenticated` only on `is_admin` and `current_user_has_active_subscription` | Pass |
| AC-QA-03 | The built browser bundle holds neither the value nor the name of any server secret (the scanner finds strings that must be there); no client component imports server-only code | Pass |
| Section 9 (headers) | `e2e/security-headers.spec.ts`, 9 tests: the three baseline headers and `Strict-Transport-Security: max-age=2592000` on a page, the login page, a static page, two redirects, two API refusals and a 404; no `X-Powered-By`; `no-store` on `/`, `/login` and `/terms` | Pass |
| Dependencies | `npm audit --omit=dev`: 1 moderate on 2026-11-17 (a Next.js advisory published after the first audit, not exploitable here); `next` and `eslint-config-next` upgraded to 16.4.6, then 0; the 13 findings of the full audit are in development tooling | Pass (dev tooling findings accepted) |
| RISK-13, 18, 23a, 26b | `e2e/rate-limits.spec.ts`, 6 tests (and 44 unit tests): five wrong passwords stop an address for that email, with the same words for an email with no account, and the owner on another address is not locked out; a right password is never counted; password reset 3 per email an hour; 60 registrations per address an hour; 10 payment starts per student per 10 minutes; 30 reports per student per hour | Pass |
| AC-AUTH-02 | `e2e/verification.spec.ts`: a wrong password on an unverified account says "incorrect email or password", not "unverified" (Supabase checks the password first) | Pass |
| Mutation checks | 22 deliberate breaks of the new code (the headers, every limit, the address reader, the eviction, the counting order, the HSTS value), each failed a test; four did not apply the first time and were redone | Pass |

Not verified in this pass: the production Supabase project and the host (they do not exist yet); what the host's proxy sends in `X-Forwarded-For` and how many workers its Node hosting starts; the Supabase Auth dashboard settings of any project; a load test of sign-in and registration; a penetration test; the Razorpay dashboard. The limits cannot stop a direct call to Supabase's sign-up endpoint or a botnet (OQ-28, RISK-32).

### Student details at sign-up (2026-11-21, DEC-72, OQ-29)

| Criterion | Check | Result |
|---|---|---|
| DEC-72 database | `supabase/tests/rls.sql`, 18 new checks (455 in all, run twice against the dev project): the trigger copies college, city and state, trims, truncates to 150, 80 and 60 and turns empty or spaces-only into null (distinct values, so a swapped column fails); a user made without them gets nulls; each length check refuses 151, 81, 61 and an empty value; a student cannot update any of the three (`permission denied`, and the value is unchanged after) and can read their own; the admin can read a student's; anon has no column privilege on them | Pass |
| Mutation checks (database) | Nine breaks inside rolled-back runs each failed the proof: the trigger not copying the college, not truncating, not trimming; a student update grant on the college and on the state; an anon select grant on the city; each of the three length checks dropped. The live grants and constraints were read back afterwards (unchanged) | Pass |
| DEC-72 validation | `auth.test.ts`, `india-states.test.ts`, `signup-data.test.ts` (608 unit tests in all): required (missing, empty, blank), trimmed, runs of whitespace collapsed, 150 and 80 allowed and one more refused, the length measured after collapsing, zero width characters removed and an invisible-only value refused, control characters made spaces, the joiners kept, a lone surrogate replaced, only the 36 listed states accepted (case-exact), the list has no duplicate and nothing over the database limit; the keys sent at sign-up equal the keys the live trigger reads | Pass |
| Mutation checks (code) | 25 breaks each failed a test: the state accepting any text, whitespace not collapsed, each limit moved by one, the minimum lowered, a field made optional or dropped, a state removed, duplicated or misordered, a key renamed, two values swapped, the referral default removed, the trigger no longer reading the city or the state, each rule of the invisible-character handling removed, both wording pins and the administrator sentence changed. **One break survived** (the matcher that finds the trigger's definition lost its tolerance for spacing): the matcher is now tested on its own and both breaks of it fail | Pass |
| Terms and Privacy | `legal.test.ts` pins the three fields in the Terms, in the Privacy list of what is collected and in the sentence on what administrators can see | Pass |
| Browser | `e2e/auth.spec.ts`: the bad-input test also expects the three messages; the terms test fills the three fields so the box is the only thing wrong, and checks that they (the state too) survive a failed submit; a new test counts the 37 options of the select (the empty choice, 28 states, 8 union territories) and, with a state added to the select from the page, expects the server to refuse it and nothing else. `e2e/phone.spec.ts`: the empty-form layout check also expects the state message | **Run 2026-11-22: 7 of 8 passed; the 8th found a real defect (the State select blanked after a refused submit), fixed and mutation-checked (PR 37), and the file then passed 8 of 8**; the other protections are not mutation-checked |
| Independent review | Two lenses (security and data access; correctness and delivery). No high finding. Fixed: invisible-only text, a lone surrogate, stale descriptions of registration (this file, the approach doc), the Privacy sentence on administrators, DEC-72's wording, a test helper. Kept: `autoComplete="organization"` | Done |
| Not verified | The browser specs ran on 2026-11-22 ("Revision round browser run" below); a successful registration through the form (it would create an account and send mail, so no spec does it): the key mapping is covered by `signup-data.test.ts` and the trigger by the proof, not end to end; real browser autofill for the three fields; the page in Safari or with a screen reader; that a direct call to Supabase's sign-up endpoint stores unvalidated text (RISK-32, OQ-28; also a value of only tabs or newlines, because `btrim` removes spaces only) | Open |

### The GPAT pattern and marks (2026-11-21, DEC-73)

| Criterion | Check | Result |
|---|---|---|
| DEC-73 rules | `src/lib/tests/gpat.test.ts` (8 tests): 180 minutes, 125 questions, +4, -1, 0; a full test is out of 500; distinct counts so a swap of the two rates shows (100 right, 20 wrong is 380; 20 right, 100 wrong is -20); below zero is possible; nothing answered is 0; the maximum scales for an older, shorter test; the rule text matches the numbers | Pass |
| DEC-73 server | `tests.test.ts`: the schema writes 180 and 125 whatever is posted (six pairs, including text, negatives, an enormous number and a valid-looking 15 and 5), and does not report the two as missing | Pass |
| Mutation checks | 11 breaks each failed a unit test: the duration, the count, the correct rate (to 3), the incorrect rate (to 0 and to +1), the two rates swapped, the maximum, the rule text, the schema writing 15 minutes, the schema writing 2 questions, the publish advice reverted | Pass |
| Browser | `e2e/admin-content.spec.ts`: the form shows "GPAT pattern", "Every test is 180 minutes and 125 questions, out of 500 marks." and the rule, and has no duration or count field; publishing with 4 matching questions says it needs 125; a test created with a duration and a count injected into the test form (the review found the first version injected them into the logout form in the page header, so it proved nothing; fixed to `main form`) is saved as 180 and 125 (as a draft, because publishing needs 125 questions). `e2e/results.spec.ts`: 3 right, 2 wrong and 1 skipped of 6 shows "10 out of 24" on the result page and "10 of 24 marks" on the dashboard | **Run 2026-11-22: passed**; not mutation-checked |
| Terms | `legal.test.ts` pins the marking rule in the Terms and that they no longer say "no negative marking" (the review found the old sentence still there) | Pass |
| Not verified | The browser specs ran on 2026-11-22 ("Revision round browser run" below); the skipped rate (marks take no skipped input, so only its constant is pinned); the marks block and the marking line on the page that starts a test (no spec reads that page); a test with 125 real questions end to end (the development database has 118 questions, so none can be published there); the admin overview's per-test average (still percentages, not marks); chapter and subject tests at 125 questions (Q6.1) | Open |

### A plan that can be bought once per person (2026-11-21, DEC-74, RISK-33)

| Criterion | Check | Result |
|---|---|---|
| DEC-74 database | `supabase/tests/rls.sql`, 33 new checks (488 in all, run twice against the dev project): `normalised_email` (Gmail dots, plus tag and googlemail.com reduce to one mailbox; capitals and a plus tag outside Gmail; a dot outside Gmail is kept; null); the three functions closed to a student, an admin-less visitor and anon, open to `service_role`; nothing bought yet; the first purchase activates; the same account and the same mailbox spelled another way are recognised, a different person is not, a plan not bought is not; the second purchase is `duplicate_plan` (payment paid with its payment id and `paid_at`, no subscription, the same answer when repeated); controls: a plan that is not bought-once can be bought twice (two subscriptions) and a different person can buy a bought-once plan; outside Gmail capitals and a plus tag are one person and a dot is another; a cancelled subscription frees the person; a repeat of the first order is `already_active`, not a duplicate; an account with no email cannot buy twice; `service_role` can ask; the function text takes the per-user lock before the per-person lock and keys the second by the person | Pass |
| Mutation checks (database) | 19 breaks inside rolled-back runs each failed the proof (two of them through the database's own error, a unique key and a missing grant, which is also a failure): the check always false, by account only, counting cancelled, the normaliser reduced to lowercase, keeping the plus tag, dropping dots everywhere, the two helper grants opened (to students, to visitors), the guard never running, its check always false, the duplicate not recorded as paid, the duplicate falling through to a subscription, the wrong result name, the person lock removed, the flag ignored, the lock keyed by account, the same account not counted (a no-email account), a repeat that is not `already_active`, `service_role` losing the helper. **One survived** (the lock keyed by account): the proof now requires the lock to be keyed by the person | Pass |
| Unit tests | `one-per-student.test.ts` (the refusal: not refused when not flagged, refused when bought, fail closed when the check fails), `http.test.ts` (the verify answer for `duplicate_plan`: 409, "payment was received", "refunded"), `webhook.test.ts` (needs attention, answered 200). 7 breaks each failed a test | Pass |
| Browser | `e2e/payments.spec.ts`: a student who has a bought-once plan gets 409 and the message from `create-order` and no payment row is added (made-up keys are enough: the check comes before Razorpay). `e2e/payments.spec.ts` also: a second payment for such a plan through the verify route is answered 409, recorded as paid with its payment id and starts no plan, and a repeat gives the same. `e2e/subscribe.spec.ts`: the buyer sees the message and no Buy button on that plan, another student still sees Buy, every other plan keeps its button (counted against the plan cards only) | **Run 2026-11-22: passed**; not mutation-checked |
| Not verified | The browser specs ran on 2026-11-22 ("Revision round browser run" below); **two simultaneous purchases by two accounts of one person** (a race cannot run inside one transaction: the lock is checked by reading the function, not by two sessions); a real Razorpay payment of a flagged plan, and the webhook delivering a duplicate; that a provider's plus addresses are one mailbox for every domain (a different real person could be refused); that a duplicate payment is found and refunded by someone (no admin page lists it, RISK-33) | Open |

### Student data and its download (2026-11-21, DEC-75)

| Criterion | Check | Result |
|---|---|---|
| DEC-75 database | `supabase/tests/rls.sql`, 32 new checks (522 in all, run against the dev project): the four functions closed to users and open to `service_role`; the matcher against the counts the fixtures make (four students found by a tag: home state Maharashtra 2, Kerala 1, a padded state matches, an unlisted one 0; part of a college name in any case 2 and 3, a blank one ignored; plan state active 1, none 2, ended 1; combinations; search by name, email and mobile; an admin never listed); bad filters refused by the list and the export; the list row has the new fields and exactly the expected keys; the export returns exactly the matching students with exactly the file's fields and the same count as the list; one log row per successful call with the admin, the row count and the filters (`search_used` and never the text); a second call logged with its own filters; a bad filter, a student id and a null id are refused and leave no row; the log table has RLS on, no insert, update or delete for users, no access for anon, is unreadable by a student and readable by an admin, and an admin cannot write it through the API | Pass |
| Mutation checks (database) | 20 breaks inside rolled-back runs each failed the proof (three of them on the current-plan ordering: an active plan beaten by a later-ending cancelled one, no tie-break, the larger id chosen): the state, college and plan filters ignored or case-sensitive, admins listed, an ended plan shown active, the email dropped from the search, the list's total ignoring the filters, a new field dropped, the export not logging, logging the search text, the export open to any id, skipping validation, the export open to students, RLS off on the log, the log writable by students or readable by all, the matcher open to visitors | Pass |
| Unit tests | `students-csv.test.ts` (31): the formula characters one by one (`=`, `+`, `-`, `@`, tab, carriage return), nothing else changed, quoting (comma, quote, line break, a space at either end), neutralise then quote, dates as the day in India (including the minutes either side of midnight there), the byte order mark, CRLF, every value in its own column with distinct values, plan words, missing values as empty cells, a hostile college and a comma in a city, Indian script text, a name starting with `-` or `@`, only a header for no students, the file name. `people-list.test.ts`: the filters parsed, an unlisted state or plan dropped, the college cut to 150, the links, and no page in the download's link even when the page hands over all it parsed. 16 breaks each failed a test (the byte order mark break had not applied the first time and the page-in-the-link break first changed nothing: both were redone) | Pass |
| Browser | `e2e/admin-student-data.spec.ts` (new): the details on each row; each filter and their combinations; the form's filters keep their values and clear; the download is 200, `text/csv`, an attachment named `students-<day>.csv`, `no-store`, starts with the byte order mark, has the header and exactly the four students, a hostile college as text and a comma kept in its cell, the mobile neutralised; the download takes the filters and not the page; the log has one row per download with the right count and filters and not the search text; a download whose `Sec-Fetch-Site` says cross-site or same-site is refused (403) and leaves no row, one that says same-origin or none is served and recorded; a student and a visitor are redirected and leave no row | **Run 2026-11-22: passed**; not mutation-checked |
| Review follow-ups | `export-guard.test.ts` (cross-site and same-site refused; same-origin, none, no header and an unknown value allowed) and `user-limits.test.ts` (20 downloads an hour per admin, the 21st refused, another admin and the next hour unaffected); migration 20 makes the export one read, proof extended to 522 by migration 21's two checks (the active plan wins over a cancelled and a future plan that end later; two plans that tie are chosen by the smaller subscription id); `export-guard.test.ts` also covers the failure answers (422 for too many students, a plain 500 otherwise) and `people-list.test.ts` that the download reads an address like the page (the first value of a repeated key) | Pass |
| Not verified | The browser spec ran on 2026-11-22 ("Revision round browser run" below); the 50,000 cap; the download opened in real Excel, Numbers or Google Sheets (how the leading quote looks); 10,000 or 50,000 students (time and memory of one jsonb in Postgres and one string in Node: no load test); the log is only readable in the database (no page); that a file opened by an admin is handled properly afterwards (outside the platform) | Open |

### About Us, the Cookie Policy and the Copyright & Intellectual Property Rights Policy (2026-11-22, DEC-76)

| Criterion | Check | Result |
|---|---|---|
| DEC-76 content | `src/content/legal.test.ts` (17 tests in all, the generic ones now cover the eight pages: no email, web address or phone number, well-formed placeholders, headings unique, route file present, footer label equals the title): About Us has the GPAT numbers of `GPAT` (180 minutes, 125 questions, 4 marks, 1 mark off, nothing for a skipped question), says plans are paid once through Razorpay and carries the placeholder for who runs the platform; the Cookie Policy says sign-in cookies, a device cookie of about 13 months, not readable by scripts, sent only to this site, no analytics, advertising or tracking, Razorpay's own cookies, and its cookie facts are the ones the Privacy page states and the code sets; the Copyright page is titled Copyright & Intellectual Property Rights Policy at `/copyright`; the footer lists the eight pages in order | Pass |
| Mutation checks | 10 breaks each failed a test: the About minutes hard-coded, the skipped rule dropped, plans said to renew, the device cookie at 24 months, cookies said to be readable by scripts, the no-analytics line dropped, the Copyright title reverted, the automated-tools rule dropped, the footer order changed, a footer link removed | Pass |
| Browser | `e2e/static-pages.spec.ts`: each of the eight footer links leads to its page with the right heading, the review notice, the layout and the footer; `e2e/phone.spec.ts`: the eight pages at phone width without sideways scroll | **Run 2026-11-22: passed** |
| Content review | One independent content review: found a spec that would have failed (a position in the list), a claim of no analytics broader than the code shows, a device cookie said to apply to everyone, a cookie not listed, and an About Us omission: all fixed and pinned | Done |
| Not verified | The browser specs ran on 2026-11-22 ("Revision round browser run" below); the name and lifetime of the cookie the sign-up and reset flows keep (look in the browser's Application tab); the footer at 320 px with the long Copyright & Intellectual Property Rights Policy label (no screenshot taken); the client's real text; whether a cookie notice is needed (a decision for the client's adviser) | Open |

### UPI (2026-11-22, DEC-77)

| Criterion | Check | Result |
|---|---|---|
| DEC-77 options | `src/lib/payments/checkout-options.test.ts` (3): the Buy button's Checkout options are found, contain no `method`, `config`, `hidden`, UPI, block, sequence or hide setting, take the amount, currency and order from the server's answer and carry no secret. 5 breaks each failed it: a method restricted to cards, a config that hides UPI, hidden contact fields, a sequence that puts cards first, a secret passed | Pass |
| Not verified | That UPI is switched on in the client's Razorpay account; a UPI payment in test mode or live; how Checkout orders the methods (UPI first is not set and was not tried) | Open |

### Revision round browser run (2026-11-22)

Run by hand against the development project on `main` at `a16581d` (a production build started by Playwright, one worker, load average 3 to 5 before each run, `E2E_PROJECT_REF` set). `npx playwright test --list`: 233 tests in 21 files.

| Run | Result |
|---|---|
| The nine specs of the round (`auth`, `phone`, `admin-content`, `results`, `payments`, `subscribe`, `static-pages`, `admin-student-data`, `home`) | 102 passed, 1 failed (8.9 minutes) |
| The failure: `auth.spec.ts:219`, the terms test, last assertion | **A code defect, not a spec defect.** After a refused submit the State select was blank (React reads a select's `defaultValue` only when it mounts, so the form reset blanked it) and the next submit was refused with "Choose your state". Fixed in `select-field.tsx` by keying the select on its saved value (branch `fix/auth-register-state-kept`). The whole `auth` file then passed (8 of 8) |
| Mutation check of the fix | The `key` line removed (the script asserted it occurred once): `auth.spec.ts:219` failed again at the same assertion, 7 others passed; restored, `git status` clean |
| The whole suite with `--grep-invert webhook`, on the branch with the fix | 210 passed, 1 failed (21.7 minutes) |
| The failure: `gating.spec.ts:404` (a finished test keeps its counts but not its review, DEC-61) | The test's own step "clearing subscriptions" (`helpers/users.ts`) threw with an **empty** error code and message, and its clean-up then failed. No assertion failed. **It did not repeat**: `gating.spec.ts` alone passed 22 of 22. Cause not found (an empty error from the Supabase API looks like a transient failure, but that is a guess); one marked throwaway user was left for the startup sweep |
| Not run | `e2e/webhook.spec.ts` (21 tests): `RAZORPAY_WEBHOOK_SECRET` is not in `.env.local`. It last passed on 2026-11-11 |
| Other checks on the branch | `typecheck`, `lint`, `format:check` and `npm test` (681 tests) each exit 0, each run alone |
| Not verified | A second full run (the suite was run once, as the handoff asks); the cause of the `gating.spec.ts:404` error; `admin-people.spec.ts:118` did not fail |

### Blogs (2026-11-22, DEC-78, item 2)

| Criterion | Check | Result |
|---|---|---|
| Database and access (migration 23) | `supabase/tests/rls.sql`, 53 new checks (575 in all, run twice against the dev project): RLS on, the five policies, the column grants; a visitor and a student read published posts only and never `created_by`, and cannot write; an admin reads all, inserts only as themselves, cannot change `slug`, `created_by`, `created_at` or `id`; every limit and the date rule refuse with their own SQLSTATE (23514, 23505, 42501); the limits themselves are allowed | Pass |
| Mutation checks (database) | 31 breaks, each put in front of the proof in the same file so its closing error rolls them back (a probe first proved that): every grant, each policy dropped, and each policy replaced by one that matches nothing or everything (so the count of five policies is not what catches it), RLS off, the trigger, each constraint, the slug index. All 31 failed the proof; the live grants and policies were checked unchanged by a clean proof run afterwards | Pass |
| Parser, validation and slugs | `body.test.ts` (37), `blog.test.ts` (validation, the slug pattern, the publish-date rule) and a longer `slugify` limit: 65 new unit tests (746 in 48 files). Headings, lists, tables (padding, cutting, no separator, wrong separator width, 12 columns at most), bold, CRLF, and that markup, links and pictures stay text | Pass |
| Mutation checks (logic) | 35 breaks each failed a test (33 before the review, 2 after it: the width limit and the separator width, each caught by its own test). A first version of the list marker patterns survived because the pattern's `\S` could never matter (lines are trimmed): the patterns now allow extra spaces and a test pins that | Pass |
| Browser | `e2e/blog.spec.ts` (17 tests): a visitor's list (newest first, date in IST, summary, no draft), a post (headings, lists, table, bold, one h1, title and description), **pasted HTML, a markdown link and picture and a script are text and run nothing**, 404 for a draft, an unknown post and malformed addresses, the homepage section (the latest three of four) and the header link, no draft or `created_by` in the page data, no sideways scroll at 360 and 1280 px with a very long title and a wide table; a student reads the same and is kept out of the admin screens; an admin sees every post with its status badge, sees no draft on the public pages, is refused bad input with what was typed kept, creates a draft (slug from the title, summary on one line, author), is refused a duplicate title, edits and publishes (the address stays, the date is set once, unpublish and publish and saving again keep it), is refused a save from a stale form, creates a post that is published at once, and deletes only after a confirm. `home.spec.ts` follows the database (the section is there when a post is published, and its Blog link is a page, not an anchor) | Pass: 17 and 10 passed together |
| Mutation checks (browser) | 31 breaks of the pages, loaders, actions and the phone-width pass: **30 failed the test that names them** (drafts on the list, the homepage or a post, the order, the limit of three, bold, the keyboard-focusable table, raw HTML, the section shown when empty, the header link, the overflow, the date, the description, the menu entry, the confirm, the first date (twice), the author, the slug source, the preview, the redirect, the toggle, both admin guards removed together, a read of `created_by`, the stale-form check, the opened-at token, and in `phone.spec.ts` the post title's long-word wrap and the table's scroll box). **One survives and cannot be caught: the slug-pattern check before the query**, because a junk slug finds no row and is a 404 either way (defence in depth only) | Pass, one known survivor |
| Copyright policy (template text) | The ownership sentence and the third-party placeholder name blog posts, as the client's list asks (item 10); `legal.test.ts` pins both and two mutations (each phrase removed) failed it | Pass |
| Defects the work found | (1) A post title of one very long word pushed the homepage 745 px wide at 360 px (a grid cell grows to its longest word): `min-w-0` on the cell, caught by the spec. (2) Two assertions of the first spec could not fail (`getByText("Saved.")` also matched the Status hint, so the check passed before the save finished; a row's text contained the draft's title, which includes the word "Draft"): both replaced by checks on the element itself. (3) The whole-suite run failed `phone.spec.ts` "every page of the app is in this file": the five new pages were not in the phone-width pass (the spec exists to find that): added, with a published post of long unbroken words and a wide table; its two mutation checks were caught. (4) The reviewers' findings below | Fixed |
| Independent review | Three lenses on the committed branch. **Security and data access:** no High or Medium; two Low, both admin-only and recorded (a future `published_at` through the API; re-running the seed brings back a deleted post, now in the seed's header). **Correctness:** two Medium, both fixed with tests: a table could multiply into about 2e8 cells from an allowed 60,000-character body (at most 12 columns, and the separator must have the header's width), and a form left open in another tab could silently undo a later change (the form carries `updated_at` and the update is conditional on it); Low items recorded in DEC-78. **Delivery:** no High; two Medium (this record said the delivery review was done before it had finished, and the handoff still said twenty-two migrations), both fixed; Low items fixed (the README's test counts, the decision range in the handoff, the changelog's section list, the exact column lists, the Copyright wording recorded, the statements in the posts listed in full) or recorded (this branch also carries the earlier follow-up commit of the QA rows for pull request 37, and one test commit bundles the home-spec change with the overflow fix) | Done |
| Not verified | The whole browser suite's final result is in the section "Browser suite after blogs" below; how it looks: screenshots at 360 px of the homepage section and of a post with tables were looked at by the assistant (readable, and the sideways overflow measured 0 on the homepage, the list, a post and a desktop post), not by the owner and not in Safari; Safari, a screen reader (the table is a labelled, focusable region, the preview heading and the post's own `##` headings are both h2); **the facts in the client's posts** (who conducts the exam, the pattern "reported in recent cycles") and the statements in five posts about what a good mock test series offers that this platform does not provide (it has marks, accuracy and per-test results, but no rank, percentile or time per question; the client's own list leaves rank out): the 6-month plan (a subject-wise report and a ranked comparison with other aspirants), the self-study guide (a series "for feedback and ranking"), the accuracy post (how long each question took), the mock-tests post (rank among aspirants, percentile, time spent, a fair comparison with other aspirants, "analysis and ranking") and the analysis post (accuracy, time per question and rank): the client approves the text (OQ-30); the seed on a production project (not run); the public list beyond 100 posts (shown without a note); that "hidden when none" holds now: it was checked by `home.spec.ts` and a mutation on the empty dev database before the twelve posts were loaded, and cannot be repeated while posts exist; a direct call of a blog server action by a non-admin (the proof covers the database layer; `requireAdmin()` in each action was read, not exercised) | Open |
| Process notes | The first two batches of browser mutation checks were invalid: the script truncated each file before reading it, so every break emptied a file and the build failed (found because the slug-pattern break reported "caught" while the spec passed by hand). The script was fixed and the whole set re-run; the results above are from the fixed run. One run in that set left its five fixture posts behind (cause not found); the rows were removed by hand (only the suite's own title prefix) and they would have been swept after an hour. The fixtures share their dates, so a leftover set can make the order-sensitive tests fail until then | Recorded |

### Browser suite after blogs (2026-11-22)

Run by hand on `feat/blog-posts` against the dev project with the client's twelve posts loaded, the webhook spec left out (no `RAZORPAY_WEBHOOK_SECRET`), one worker, a production build, load average 3 to 5. 250 tests are listed in 22 files; 228 ran (the webhook spec's 21 and the one header test with "webhook" in its title were left out): **227 passed, 1 failed, 23.2 minutes.** The failure was `phone.spec.ts` "every page of the app is in this file": the five new blog pages were not in the phone-width pass. They were added, the whole `phone.spec.ts` file then passed (8 of 8) and left no rows behind. **The whole suite was not run a second time after that change**; the code under test did not change between the two runs, only that spec. `e2e/webhook.spec.ts` (21 tests) was not run. After a completed run the table holds only the twelve seeded posts (counted).

## Not verified yet

- Real verification and reset emails (needs custom SMTP and the templates, OQ-15).
- `src/app/error.tsx` at runtime: it compiles and builds and uses `retry()` as Next documents, but the failure it handles (database down mid-request) was not provoked.
- Re-registering an unconfirmed email with a different mobile number: whether Supabase keeps the old mobile in the profile. It needs one test with a real mailbox.
- Auth rate limits behind the app server's single IP (RISK-18): needs a load test against the hosted project.
- The production Supabase project: JWT signing keys (the other-device message relies on asymmetric keys, which the development project uses), Auth settings, SMTP, region.
- Node 22 on the chosen host (OQ-10).
- Payments, the timed test engine, results, report-a-question, the student dashboard and the admin dashboard: later weeks.
- The static pages' text is template text and has not been read by the client or a lawyer. Not checked: the pages in Safari, with a screen reader, or in print; whether the legal wording is sufficient for India (a lawyer's job); statements that depend on decisions not yet made (refund rules, data region, retention, support channel, operator name) are placeholders.

## Previous year papers (item 3, DEC-81, 2026-12-15)

Migrations 25 and 26, on the branch `feat/revision-round-final`, applied to the development project.

| Area | What was checked | Result |
|---|---|---|
| Database rules (the RLS proof, 30 checks, run twice: 605 in all) | The trigger functions are not callable through the API; there is one previous-year subject at most; the flag of a subject cannot change in either direction and its other columns can; eight wrong rows (by insert and by update: a paper's question with a difficulty or without a place, another question with a place or without a difficulty, a move into or out of the papers) are each refused with `PY001`; a place of 0 is refused; an ordinary edit of either kind works; `admin_save_question` saves a paper's question with no difficulty and keeps its place and key, and refuses a new one and a difficulty; `admin_import_questions` stores the place, refuses an ordinary row into a paper, and stores an ordinary row as before | Pass |
| A paper as a test (the proof) | Four questions stored out of order and a draft: the attempt is the four published questions in the order of their places, 4 questions and 7 minutes; a second student gets the same paper; a subject test and a mock test of the previous-year subject, and a chapter test that names another subject, draw nothing (P0001); practice by that subject or chapter draws nothing (P0002); a mock test that asks for every published question of the bank is filled only with the papers' questions too; a paper with a question unpublished cannot be started | Pass |
| Mutation checks | Nine wrong versions of the new SQL, each run with the proof: paper ordered by id, paper including drafts, other tests drawing paper questions, a mock of the whole bank not drawing them, practice drawing them, an ordinary question without a difficulty, a paper question with one, the flag changing, the import dropping the place. Each was refused (seven with the block's own FAIL message, two by the error the wrong function raised) | Pass |
| Browser (`e2e/papers.spec.ts`, 4 tests, a production build) | The Tests page lists the paper under "Previous Year Papers" with "Previous year paper", its time and length, and not under the other heading, and an ordinary test the other way round; a paper started in the browser holds its four questions by place and shows the first; one right answer gives "4 out of 16"; the review shows no difficulty; the practice form and the homepage do not offer the subject (the ordinary subject is the control); an admin sees "Previous year paper", gets a notice and no form on the paper's page (an ordinary test has the form), does not find the subject in the test form, edits a paper's question with no difficulty field and the stored row keeps a null difficulty and its place; the question list says "No difficulty" | Pass |
| Unit tests | `isPaper`, `testKindLabel`, `newestPaperFirst` (753 tests in all) | Pass |
| The client's papers | 34 files, 2,812 rows: each checked with `questionSchema`; 2,748 stored with their places, 64 refused (58 with options that repeat, 4 repeated in their paper, 2 with a missing option); afterwards 34 published papers, every paper's `question_count` equal to its published questions, no paper question with a difficulty or without a place | Pass |
| Not verified | A paper of the real size taken to the end in a browser (125 questions, the navigator, the timer over hours); the 180-minute paper's autosave under load; the papers on a phone at 360 px (only the spec's desktop size); the new messages of the question form (`PY001`) in a browser, since the form does not let an admin reach them; the spec's wrong-version checks one by one (the proof's were done); the whole browser suite after this change is recorded in section 1 when it has run | Open |

## A student's own test (item 5, DEC-82, 2026-12-15)

Migrations 27 and 28, on the branch `feat/revision-round-final`, applied to the development project.

| Area | What was checked | Result |
|---|---|---|
| Database rules (the RLS proof, 28 checks: 633 in all, run twice alone) | `start_own_test` is callable by service_role only, and a student's direct call and a student's own insert of a test row are refused; the row made (owner, creator, trimmed title, type by scope, length, time, published) and its attempt (the student's, the questions of the scope, the time); a second while one runs is refused (23505) and leaves no row; another student does not read it, the owner and an admin do; another student cannot start it, the owner cannot start it again, and another student cannot start an own test nobody has taken; a chapter test with a difficulty; the third in a day with a limit of 2 is refused (OT001) with no row, another student has their own count, a test older than 24 hours no longer counts; too few questions is refused (P0001), leaves nothing and is not counted; nine refusals of the caller and the choices (no plan, a chapter of another subject, an unknown chapter or subject, the previous-year subject, no length, time or limit, an empty title); the admin overview lists no own test | Pass |
| Mutation checks | Ten wrong versions: anyone may start an own test; an own test can be taken again; no daily limit; the limit never forgets; papers allowed; the row has no owner; own tests on the overview; everyone reads own tests (the policy): each refused. "Anyone may start" passed at first, because every own test already had its owner's attempt: a check with a test nobody has taken was added and it is refused now. "No plan needed" in `start_own_test` is equivalent: `start_test_attempt` refuses a student without a plan too | Pass |
| Browser (`e2e/own-tests.spec.ts`, 5 tests, a production build) | Too few questions: "Only 3 questions match these choices, and a test needs 125.", the choices kept, nothing made; a test of a subject of 131 questions: the attempt's 125 rows are all of that subject, the test row is the student's with the pattern's length and time; while it runs another is refused with the way to the running test; handed in: "4 more", in the recent tests, in no list, its own page is a 404 for the owner, for another student and in the admin console, and it is not in the admin's list or overview; with five made the page says so and the button is disabled; with one of them a day old one more is made, and a page opened before that is refused by the server with the limit's message | Pass |
| A defect the spec found | The limit's refusal showed "Something went wrong": the code PT001 is read by PostgREST as an HTTP status. Migration 28 uses OT001 | Fixed |
| Not verified | The whole browser suite after items 3 and 5 (a run after item 3 was stopped at 112 of 232 with no failure); an own test of all subjects on the real bank taken to the end; two requests at the same moment from one student (the lock was read, not raced); the form on a phone at 360 px | Open |

## Referrals (item 8, DEC-83, 2026-12-15)

Migration 29, on the branch `feat/revision-round-final`, applied to the development project.

| Area | What was checked | Result |
|---|---|---|
| Database rules (the RLS proof, 31 checks: 664 in all) | The four functions are not callable by signed-in or anonymous users; every profile has its own code of 8 capitals and digits; a friend who typed the code (in small letters, with spaces) is recorded as referred and the typed text is kept; a code that is nobody's and an admin's code make no referral and do not fail the sign-up; a student cannot change their own referrer, code or cashback mark, call the summary, or read another student's profile; a self-referral and a mark without a referrer are refused by the table; the summary and the admin's list before any payment, after two friends paid (order by first payment, a created and a failed order are not payments, the referrer's and the friend's details, the limit); the mark is stored with the admin, kept as first set, shown in the list, cleared; refused past the cap, for a student who was not referred, for an unknown student and without a cap; a refunded friend stops counting, the next moves up, and the mark is refused | Pass |
| Browser (`e2e/referrals.spec.ts`, 4 tests, a production build) | The register form refuses a code that is nobody's with its message, keeps what was typed and makes no account; the dashboard shows the student's code and "Nobody has joined", then "2 friends have joined ... 0 of them", then "1 of them has bought a plan", and never names the friends; the admin reaches Referrals from the menu, sees the referrer's card (name, email, code, "2 joined, 1 counts, 0 cashbacks paid, 1 to pay"), "Counts (1 of 10)" with a button for the friend who paid and no button for the one who has not, marks the cashback paid (stored with the admin), and takes it back after a question; a student cannot open the page | Pass |
| Unit tests | `src/lib/referrals.test.ts` (8; 767 in all) | Pass |
| Not verified | Mutation checks of migration 29 (not done); a sign-up through the real form with a valid code and a real email; an eleventh paying friend in a browser (the cap is checked in the proof with a cap of 1 and 2); the page with hundreds of referrals; the whole browser suite after items 3, 5 and 8 | Open |

## The owner's interface changes (DEC-84, 2026-12-15)

Migration 30, on the branch `feat/revision-round-final`, applied to the development project.

| Area | What was checked | Result |
|---|---|---|
| Static checks | Typecheck, lint, format check, build; 763 unit tests (the practice form needs a subject and has no count; `PRACTICE_QUESTION_LIMIT`); the RLS proof 664 (the refused count is 5,001 now) | Pass |
| Browser, the specs most affected (48 tests, a production build) | `papers` (the menu entry, the page of papers, the Tests page without them), `own-tests`, `referrals`, `navigation` (the renamed entry), `subscribe` (the renamed heading), `home` (the subjects of the homepage, without the previous-year subject), `test-engine` (the navigator's five states in its new place) | Pass |
| A defect found on the way | A star inside the label's text broke every login of the suite (fields are looked up by their exact label): the star is drawn by the style sheet now | Fixed |
| Not verified | The header's name link and the "Back to the homepage" link by a spec of their own; the dashboard's scrolling box; the star's colour and place by eye on a phone; the question list on the left at 768 px exactly; a practice session of a subject of 2,000 questions; the whole browser suite | Open |

## The client's policies and look (item 10, DEC-85, 2026-12-15)

No migration. On the branch `feat/revision-round-final`.

| Area | What was checked | Result |
|---|---|---|
| The conversion of the six documents | The script compares every document with its output, character for character without spaces, and stops on a difference: 21, 15, 12, 11, 7 and 10 numbered sections (Terms, Privacy, Refund, Disclaimer, Cookie, Copyright), two tables of plans | Pass |
| Unit tests (`legal.test.ts`, 18; 767 in all) | The six client pages are exactly those six, come from the generated file with nothing added and no placeholder of ours, keep their numbered sections in order with text under each, name the client's address, and keep the plans as tables of a header and four rows; About Us and Contact Us still follow the template rules; the code still has no analytics or browser storage and the cookie options are as before; `bestValuePlanId` | Pass |
| Browser (53 tests of six specs, a production build) | `static-pages`: every footer link as a visitor, a student and an admin; the two template pages show the notice and the six policies do not and name the client's address; the refund page's sections, sub-headings and table; no sideways scroll at phone widths. `phone`, `practice`, `results`, `home`, `subscribe` with the new colours and font | Pass |
| Colour contrast (computed) | Text on cream 12.6:1, muted text on cream 6.2:1 and on white 6.9:1, white on green 9.4:1, green on amber 4.6:1 | Pass |
| Not verified | The look by eye on every page, on a phone and in Safari; the amber card with the real plans (the development project has placeholder plans); headings on every admin page; the whole browser suite | Open |

## The owner's second round, the brand and the plans (DEC-86, 2026-12-16)

No migration. On the branch `feat/revision-round-final`.

| Area | What was checked | Result |
|---|---|---|
| Static checks | Typecheck, lint, format check, build; 767 unit tests (the best value plan, the referral rules without a limit, About Us as the client's page, the cashback amounts) | Pass |
| Browser, by spec (a production build) | `home` (one button; Start Preparing to the dashboard for a student and the plans' buttons to the pricing page; the sections in their new order; no sideways scroll from 320 px), `navigation`, `papers` (a tile is square, is the link, shows Start on hover), `phone`, `subscribe`, `referrals` (the card's heading, amounts and Copy code; no limit), `static-pages` (About Us without the template notice), `test-engine`, `practice`, `results`, `own-tests`: 59 of 59 twice on the builds before the carousel, then the six specs named in section 1 on the last build | Pass |
| By screenshot | The logo in the header and on the login page; the header on one row at 1440 px; the test screen (the panel of numbers, the card, the clock); the tiles of papers with Start on hover; the pricing page with the amber best value card; the carousel at 1440 px and at 360 px (no sideways scroll measured) | Seen |
| Defects found on the way | The logo and the long placeholder name pushed the public header 18 px off a 320 px screen (the name is cut short now, and is shorter); a throwaway post of a browser spec was on the homepage while the owner looked (it is deleted by its spec) | Fixed |
| Not verified | The referral card by screenshot; the carousel's automatic movement and its pause by a spec; the Copy code button in a browser that refuses the clipboard; the wide test screen between 768 and 1024 px; Safari; the whole browser suite in one run; the seven specs not named above (admin, auth, device lock, blog, security headers, payments, gating) since the last full run | Open |

## The free tier, six more papers, long practice sessions (DEC-87, 2026-12-16)

Migrations 31 and 32, on the branch `feat/revision-round-final`, applied to the development project.

| Area | What was checked | Result |
|---|---|---|
| Database rules (the RLS proof, 20 checks: 684 in all) | `chapter_is_free` is not callable by users; a student without a plan reads the published questions of a free chapter and a free paper (4), none of a paid one, no answer key, and cannot mark a chapter free; a visitor reads none; free practice is the free chapter's two published questions; a paid chapter, a subject, the whole bank and an unknown chapter are refused (42501); an answer in a free session is judged and one in a session whose chapter is no longer free is refused; the free paper starts; a paid paper, a chapter test on the free chapter, a mock test and an own test are refused; a deactivated free chapter is not free, for practice and for reading | Pass |
| Mutation checks | Seven wrong versions, each refused: a deactivated chapter stays free; practice of anything; answers in any session; any chapter test on a free chapter; every paper; a policy that lets every signed-in user read; a policy that ignores free chapters | Pass |
| A defect the proof found | Migration 31 checked the plan after inserting the attempt, so a call that could have no attempt failed with 23503, not 42501. Migration 32 checks before the insert | Fixed |
| Browser (`e2e/free-tier.spec.ts`, 4 tests; with `static-pages` and `practice`, 19 of 19) | Without a plan: the Practice page offers only the free chapter, needs a chapter, and the session is its six questions with the key after an answer; the free paper is listed, taken and reviewed, the paid paper is not listed and its page has no Start; the Tests page and an ordinary test still ask for a plan; an admin marks a chapter free and paid again. The contact page shows the email and Instagram links and no placeholder | Pass |
| A long practice session (by hand, in a browser) | A whole subject of 1,998 questions: opened in 7.5 s, an answer was judged, a reload took 4.9 s, the session finished to its summary. Before the fix the page asked for every question in one request | Pass |
| The six papers | 750 rows checked with `questionSchema`; 728 stored, 22 refused (listed for the owner); 40 published papers, each with its count equal to its published questions | Pass |
| Hosting (local) | `next build --webpack` with `output: "standalone"` builds; its CSS holds raw `@apply` and `@theme` and no utility class: the styles are not compiled by a webpack build (OQ-35) | Open |
| Not verified | The whole browser suite; the free tier on a phone; a free student's bookmarks; Hostinger itself; the email sender | Open |
