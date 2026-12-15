# Demo guide

A walkthrough for presenting the platform to the client: how to prepare, what to show and in which order, and what is not built yet. It takes about 25 minutes. Rehearse it once the day before.

What exists is the student side (register, log in, practice, take timed tests, see results, a dashboard, bookmarks, reporting a question) and the admin side (subjects, chapters, questions, bulk upload, tests, reported questions). Payments, the email sender and the admin figures are the next phase: see "Not built yet" at the end and say so plainly when it comes up.

## Before the demo

**The day before**

1. Get the latest code and check it is healthy:

   ```bash
   git switch main && git pull --ff-only
   npm ci
   npx supabase migration list --linked      # local and remote the same
   npm run typecheck && npm run lint && npm test
   ```

2. **Content.** The demo uses whatever questions are in the database. With the sample data (`supabase/seed.sql`) there are 3 subjects, 6 chapters, 18 questions and 3 plans, and everything below works as written. The client's first file is already imported (100 questions, subject "Biostatistics and Research Methodology", chapter "Design and Analysis of Experiments"), so the database now has 4 subjects, 7 chapters and 118 questions; the demo accounts' history uses the sample subjects. For a further client file: create the subjects and chapters in the admin console first (an upload never creates them), then import it. Do this a day early and read through a few questions and explanations. Also import one real Excel file (`.xlsx`) saved from Excel itself, and check the questions look right.

   The demo script needs at least one active plan and one published question, and the sample upload file `docs/demo-import.csv` names the **sample** subjects and chapters (Mathematics, Physics, General Knowledge). If the client's content replaces the samples, open the file and change its `subject` and `chapter` columns to the client's, and keep the last row's chapter as one that does not exist (it is there to show the error).
3. **Run it the way you will present it.** The development server compiles every page the first time it is opened, which looks slow on stage. Use the production build:

   ```bash
   npm run build && npm start        # http://localhost:3000
   ```

   Present in **Chrome** (or Firefox) and rehearse in the same browser: the production build sets secure cookies, which Chrome and Firefox accept on `localhost` but Safari may not, and then login does not stick.

4. **Create the demo accounts and data.** They are made in the database the app points at. Run the command first **without** `--yes`: it only prints the project it would use. Check that this is the project the demo uses, then run it with `--yes`:

   ```bash
   node --env-file=.env.local scripts/demo-accounts.mjs create
   node --env-file=.env.local scripts/demo-accounts.mjs create --yes
   ```

   It prints three accounts with passwords, once. Copy them somewhere private. It also creates two published tests ("Demo: Subject sprint" and "Demo: Mixed mock"), a few finished sessions and one finished test for the first student, two bookmarks, and one open report. Running it again resets everything and prints new passwords. **If you rehearse the walkthrough, run `create` again afterwards**: the rehearsal's import would otherwise leave the five questions behind, and the live upload would not show "5 ready to import".

5. **Two browser windows**, one for the student and one for the admin (a private window or a second profile, so the logins do not interfere). Log the admin in now (it opens the admin console; an admin has no student dashboard). Leave the student window logged out: it starts on the home page and logs in at step 2. Set the zoom so the back row can read it.

**Rules of the room**

- Each account is logged in on **one** browser. Logging in again elsewhere signs the first one out (that is a feature, shown in the optional last step).
- "Choose plan" and "Buy Subscription" lead a logged-in student to the plans page. Buy works only when Razorpay test keys are set on the server and one test payment has been made by hand (payments also need the webhook, W4-03, before they are used for real): until then the buttons are disabled with a line saying payments are not open yet, and you should not click them. The demo accounts already have a plan.
- Have the sample upload file open: `docs/demo-import.csv`.

## The accounts

| Role                  | Email                        | What it shows                                                           |
| --------------------- | ---------------------------- | ----------------------------------------------------------------------- |
| Admin                 | `demo.admin@example.test`    | The admin console                                                       |
| Student (has history) | `demo.student1@example.test` | A dashboard with numbers, results, bookmarks, an open report            |
| Student (new)         | `demo.student2@example.test` | The first-time experience: empty dashboard, ready to start              |

Both students have an active plan for 60 days. Passwords are printed by the script when you create the accounts.

## The walkthrough

Times are a guide. The bold line is the point to make.

**1. The home page, logged out (2 min).** Scroll: subjects, how it works, pricing, FAQ. **A clear path from "what is this" to "register".** Say the wording, the brand and the prices are placeholders until the client supplies them.

**2. The student's dashboard (3 min).** Log in as `demo.student1@example.test`. Subscription ("Active until ..."), the numbers (attempted, correct, incorrect, accuracy), overall progress, progress per subject, recent tests, the performance history, bookmarks. **Everything a student needs to see how they are doing, at a glance.** Mention that a student whose plan has ended still sees their numbers and a prompt to renew.

**3. Practice (4 min).** Practice: choose a subject and a chapter. (The sample chapters hold only a few questions each, so a session is short.) Answer one and press Check: the right option and the explanation appear. Bookmark one. Press Report on another and send a reason. Skip one and come back with the question numbers. Finish and show the summary. **Learn from each answer straight away.**

**4. A timed test (6 min).** Tests, open "Demo: Subject sprint", Start. Point out the clock and the question numbers with their colours (not visited, not answered, answered, marked for review, answered and marked for review). Answer two, mark one for review, skip one, clear one. Refresh the page: the clock and the answers are still right (**the time is kept by the server, so it cannot be cheated and survives a refresh**). Submit, read the confirmation, confirm. On the result: score, correct, incorrect, skipped, accuracy, and every question with the right answer and the explanation. **The right answers are only revealed once the test is over.**

**5. The dashboard again (1 min).** The new test is in the recent tests and the history, and the numbers have moved.

**6. The admin console (8 min).** Switch to the admin window.

- **Overview:** the figures at the top (registered users, paid users, active subscriptions, revenue in rupees, questions attempted, average accuracy) and below them every test with its attempts, average marks and average time. Take a test as the demo student first and refresh: the numbers move.

- **Subjects and chapters:** add a chapter, move one up, deactivate and activate again. A subject that still has questions cannot be deleted.
- **Questions:** the list with filters and search; open one; add a new question (the form needs one correct option and an explanation).
- **Bulk upload:** Questions, Import from file. Choose `docs/demo-import.csv`, Check file. The preview says "5 ready to import, 1 row with problems" and names the bad row (a chapter that does not exist). **Nothing is stored until you confirm.** Import the five, then open them in the list (search for "[Demo]").
- **Tests:** New test, type "Subject test", choose a subject and 15 minutes. The page shows live how many published questions match. Ask for more questions than match (with the sample data, 10 is already more than any subject has) and try to publish: it is refused with the numbers. Lower the count to what matches and publish. Back on the student window the test is now listed.
- **Students and Subscriptions:** the students list shows each student's plan ("Active until ..." or why not), their college, city and state and the referral code they used, with a search box and filters (state, part of the college name, plan), and a **Download these students (CSV)** button that gives the whole filtered list as a file that opens in Excel (each download is recorded); the subscriptions list has Active and Not active filters and shows the payment each plan came from. Each student has a form to change or release their mobile number: it changes real data, so show it on a student you can put back.
- **Reports:** the student's report is there with the reason, who sent it and when. Open the question, change something, come back and Resolve (or Dismiss). **Students help keep the questions right.**
- **Blogs:** the Blogs page lists the posts, each Draft or Published. New post: a title, a short summary, the text (the form says how to write a heading, a list, a table and bold words) and a status, then Create post. Open a post, change it, Save changes, and the preview under the form shows how it reads. Publish, Unpublish and Delete (it asks first) are on the list. A published post is under **Blog** in the header and in **From the blog** on the home page (the latest three); a draft is never shown to visitors, even when an admin is signed in. **The text is plain on purpose: no pictures and no links.**

**7. Optional: one device at a time (2 min).** Log the first student in on a second browser. The first browser is signed out with a message the next time it loads a page, so reload it. **An account cannot be shared between several people at once.**

**8. Close (1 min).** What comes next: payments, emails, the remaining pages and the admin figures (below).

## Questions you are likely to get

- **Can students pay yet?** Not yet. Subscriptions and payments by UPI, cards and net banking are the next phase; for the demo the plans were set up directly.
- **Will they get emails?** Verification and password-reset emails need an email sending account, which is still to be set up. For the demo, accounts are prepared.
- **Can we add images or formulas to questions?** The agreed scope is plain text. Images and rich text were left out on purpose.
- **Can we change the plans and prices?** Plans are set up for the client by the developer, not edited in the admin console.
- **Is this the real database?** No. The demo runs on a development environment. The live one is set up later, in the client's own account.

## Not built yet

Say these before they are noticed:

- **Payments.** There is no way to buy a plan yet. The "Choose plan" buttons lead to the registration page when logged out, and to the plans page when logged in. Buying works in Razorpay test mode only, once the keys are set; the prices shown are placeholders.
- **Emails.** Sign-up verification and password-reset emails are not working until an email sending account is set up. A new account cannot be completed by email.
- **About Us, Terms, Privacy, Cookie Policy, Refund and Cancellation, Disclaimer, Contact and Copyright & Intellectual Property Rights pages.** The footer links open eight pages, but their text is template text for the client and their legal adviser to review (each page says so), and the contact details are placeholders ("[to be provided]") until the client supplies them.
- **Home page text and brand.** Testimonials, FAQ, tips and the platform name and logo are placeholders until the client supplies them.
- **Admin figures.** The overview shows the platform's figures and each test's results. They are computed from the database on every load, and a test a student walked away from counts as timed out only when that student next opens the site (the page says so).
- **Hardening before launch.** Sign-up abuse protection, a full test pass and a security review are planned before the live release.

## If something goes wrong

- **A page is slow or stuck.** Reload it. Running the production build (`npm run build && npm start`) avoids the slow first visit of the development server.
- **"Could not reach the server".** The connection dropped; the page keeps what was typed and works again when it is back.
- **A student is signed out unexpectedly.** The same account was logged in somewhere else. Log in again.
- **The data looks wrong or a test was left half done.** Reset everything: run the `create` command again (it removes the demo data first) and log in with the new passwords.

## After the demo

```bash
node --env-file=.env.local scripts/demo-accounts.mjs remove --yes
```

This deletes the demo accounts, their history, the two demo tests and any question imported from `docs/demo-import.csv`, and nothing else. Delete anything else you created during the demo by hand in the admin console.
