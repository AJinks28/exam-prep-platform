# Operator guide for the admin console

This guide is for the person who runs the platform day to day. You do not need to write code. Everything here is done in the admin console, in your web browser.

The menu on the left of the console has nine entries: Overview, Subjects, Questions, Tests, Students, Subscriptions, Referrals, Reports and Blogs. On a phone, the menu opens from the button at the top left.

## 1. Signing in, and how the first admin is made

1. Go to the site and open the Log in page. Use your normal email and password.
2. After you log in, you land on the Admin console. Use "Log out" at the top right when you are done.
3. If you forget your password, use "Forgot password?" on the Log in page, as a student would.
4. If a student account opens `/admin`, it is sent to the student dashboard instead. Students cannot use the console.

How the first admin is made:

1. The person registers on the site like a student and verifies their email.
2. The developer (or whoever holds the login for the platform's database) then changes that account's role to admin. This is done once, in the database. It cannot be done from the console.
3. The console has no screen to add or remove admins. To add another admin, or to remove one, ask the developer.

## 2. Subjects and chapters

Open Subjects. Students see subjects and chapters in the order shown here.

To add a subject:

1. Under "Add a subject", type the Name (up to 100 characters). The Description is optional (up to 300 characters) and is shown on the homepage.
2. Press "Add subject". It goes to the bottom of the list.

To change a subject, press Edit (or click its name). You can then:

- Rename it or change its description, then press "Save changes". The web address of the subject was fixed when it was created and does not change when you rename it.
- Press "Deactivate subject". An inactive subject, and all its questions, are hidden from students. Press "Activate subject" to bring it back.

To add chapters, open the subject. Under "Add a chapter", type the name (up to 100 characters) and press "Add chapter". To rename a chapter, edit its name in its box and press "Rename". Each chapter also has Up, Down, Deactivate (or Activate) and Delete.

To change the order, press Up or Down next to a subject on the Subjects page, or next to a chapter on the subject's page.

Names must be unique: two subjects cannot have the same name (or a name that is almost the same), and a subject cannot have two chapters with the same name.

Why Delete can be refused:

- A chapter cannot be deleted while it still has questions or tests.
- A subject cannot be deleted while it still has chapters, questions or tests.
- In both cases the console tells you to deactivate instead. Deactivating is safe and can be undone.

## 3. Questions

Open Questions. The list shows 25 questions a page. You can search the question text and filter by subject, chapter, difficulty and status, then press "Apply".

To add a question, press "New question". You need at least one subject with a chapter first. The form has these fields:

| Field | Rule |
|---|---|
| Subject and Chapter | Required. The chapter list shows the chapters of the chosen subject. |
| Question | Required. Up to 2000 characters. |
| Option A and Option B | Required. Up to 500 characters each. |
| Option C, D and E | Optional. Fill them in order: you cannot fill D and leave C empty. |
| Correct | Choose exactly one option. It must have text. |
| Explanation | Required. Up to 5000 characters. Students see it after they answer. |
| Difficulty | Easy, Medium or Hard. |
| Status | Draft or Published. |

Rules to know:

- No two options may be the same (capital letters and extra spaces do not count as a difference).
- Text only. There is no way to add a picture, a table or a formula picture to a question. Line breaks are kept.
- A new question starts as Draft. Only Published questions are shown to students. Set the Status to Published when it is ready.
- Press "Create question" to save a new one. To change one, click it in the list, edit it and press "Save changes".
- "Delete question" asks you to confirm. If students have already practised the question, it cannot be deleted. Set it to Draft instead.

## 4. Bulk upload of questions

Use this to add many questions at once. Open Questions, then "Import from file".

Before you start, the subjects and chapters in your file must already exist (section 2). An upload never creates a subject or a chapter. Questions cannot be uploaded into a previous year paper (section 5): the upload does not know that subject.

1. Press "Download the template". It is a CSV file that opens in Excel.
2. Delete the two example rows. They use a made-up subject, "Example subject", and would be reported as errors.
3. Fill in one question per row, on the first sheet.
4. Save the file as CSV UTF-8 ("Save as", then "CSV UTF-8 (Comma delimited)"), or as an .xlsx file.
5. On the import page, choose the file and press "Check file".
6. Read the result. Nothing is stored yet.
7. Press "Import N questions" to store the valid rows.

The columns:

| Column | Needed? | What to write |
|---|---|---|
| subject | Yes | The name of an existing subject. |
| chapter | Yes | The name of an existing chapter of that subject. |
| question | Yes | The question text. |
| option_a, option_b | Yes | The first two options. |
| option_c, option_d, option_e | No | More options, filled in order. |
| correct_option | Yes | A, B, C, D or E. |
| explanation | Yes | The explanation. |
| difficulty | Yes | easy, medium or hard. |
| status | No | draft or published. Empty means published. |

Other rules:

- The limits are 5 MB and 5,000 questions in one file. For more, split the file and upload the parts one after the other.
- Subject and chapter names are matched without regard to capital letters or extra spaces. Column names too.
- Columns that are not in the list are ignored, and the page lists them.
- The same limits and rules apply as in the question form (lengths, no repeated options, no gaps).

The preview ("What the file contains") shows how many rows were read, how many are ready, how many have problems, and how many will be published or saved as draft. Under "Problems" each line names the row number (the same number you see in Excel, where the top row is row 1) and the column. The list shows the first 200 problems.

What counts as a duplicate: a question whose text is the same as one already stored in the same chapter (ignoring capital letters and extra spaces), whether the stored one is published or draft. A question that appears twice in the file is also reported, from its second appearance on. A duplicate is a problem row and is skipped.

Importing only the valid rows: rows with problems are skipped, and the others are all stored together or not at all. After the import the page tells you how many rows were skipped. Fix those rows in your file and upload the whole file again: the questions already stored are recognised as duplicates and left out, so nothing is stored twice.

## 5. Tests

Open Tests. Every test follows the GPAT pattern, and this cannot be changed:

- 180 minutes and 125 questions.
- +4 marks for a correct answer, -1 for a wrong answer, 0 for a skipped question. The most a student can score is 500, and the score can be below zero.

To make a test, press "New test" and fill in:

| Field | Meaning |
|---|---|
| Title | Required. Up to 120 characters. |
| Description | Optional. Up to 500 characters. |
| Type | Chapter test, Subject test or Mock test. |
| Difficulty | Any difficulty, or Easy, Medium or Hard. |
| Subject | Needed for a chapter test and a subject test. For a mock test, leave it empty to draw from every subject. |
| Chapter | Needed for a chapter test only. |
| Status | Draft or Published. |

The form shows how many published questions match the scope you chose. Only published questions in active subjects and active chapters are counted.

A test cannot be published unless at least 125 published questions match it. If there are fewer, the console says "Only N published questions match this test, and it needs 125. Add questions or choose a wider scope." Add questions, or choose a wider scope (for example a subject test instead of a chapter test, or any difficulty).

On the Tests list, each test shows its matching count and a Publish or Unpublish button. If a published test no longer has 125 matching questions (for example because questions were set to Draft), the list says it is short and that students cannot start it.

Tests made before the GPAT pattern was introduced keep their old length until they are saved again in this form, which sets them to 180 minutes and 125 questions.

There is no Delete for tests. To hide a test, press Unpublish. The list shows the 50 most recently changed tests.

### Free chapters and free papers

A student who has no plan can still use what you mark as free.

- On a subject's page, each chapter has a **Make free** button. A free chapter shows a "Free" badge, and **Make paid** takes it back.
- A student without a plan can practise a free chapter, all of its questions with their explanations.
- The previous year papers are chapters of the subject "GPAT Previous Year Papers". Mark a paper's chapter free there, and a student without a plan can take that paper and see its review.
- Everything else still needs a plan: the other chapters and papers, mock, subject and chapter tests, the tests students make themselves, and bookmarks.
- A chapter you deactivate is not free while it is inactive.

### Tests that students make themselves

On their Tests page a student can make a test of their own: they choose a subject (or all subjects), a chapter (or all chapters) and a difficulty (or any), and get 125 questions picked at random and 180 minutes. It starts at once and is taken one time. A student can make 5 of these in any 24 hours. If fewer than 125 questions match the choice, the student is told how many do.

These tests belong to the student. They are not in your list of tests and not in the Tests part of the Overview, and you cannot change them. Their answers are counted in "Questions attempted" and "Average accuracy".

### Previous year papers

The papers of past years are tests too. Students see them on a page of their own, "Previous Year Papers" in their menu, newest first.

- A paper has its own questions, in the paper's own order, and its own length and time. It does not have to be 125 questions. It is marked the same way: +4, -1, 0.
- In the list of tests a paper says "Previous year paper". You can Publish or Unpublish it there. Opening it shows what it is, with no form: its questions, length and time cannot be changed in the console.
- The papers and their questions are loaded by the developer. To add a paper, send the developer the file.
- The questions of the papers are kept in one subject, "GPAT Previous Year Papers", with one chapter for each paper. You can find a paper's questions in Questions by choosing that subject and the paper's chapter.
- To correct the text of a paper's question, open it from Questions and save it. A paper's question has no difficulty, and it cannot be moved to another subject. A new question cannot be added to a paper in the console.
- If you set one of a paper's questions to Draft, students can no longer start that paper, and the list of tests says it is short. Publish the question again, or ask the developer to shorten the paper.
- Students cannot practise the questions of the papers, and the papers' subject is not shown on the homepage. A mock test that covers all subjects and any difficulty can draw them.

## 6. Students

Open Students. The list shows 25 students a page: name, plan state, email, mobile number, join date, college, city, state, plan name and the referral code used (if any).

- Search by name, email or mobile number.
- Filter by State, by College (type part of the name) and by Plan (Active, Not active or No plan). Press "Search". "Clear" removes the filters.

Download: press "Download these students (CSV)". The file holds every student that matches your search and filters, not only the page you see. It opens in Excel. Its columns are Name, Email, Mobile, College, City, State, Joined, Plan, Plan status, Plan starts, Plan ends and Referral code used.

- Each download is recorded (who downloaded, when, how many students, and which filters). The console has no page where you can read this record. Ask the developer if you need it.
- Mobile numbers in the file start with an apostrophe. This is deliberate: it stops Excel from treating text typed by students as a formula.
- You can make 20 downloads an hour. If more than 50,000 students match, the console asks you to narrow the filters.

Changing or releasing a mobile number:

1. Find the student and open "Change or release the mobile number".
2. Type a valid 10-digit Indian mobile number, or leave the box empty to release the number so that it can be used on another account.
3. Press "Save".
4. If the number belongs to another account, the console says so. Release it on that account first.

The console keeps no history of number changes that you can read.

## 7. Subscriptions and payments

Open Subscriptions. It lists every plan a student has, with the latest end date first, 25 a page. Use the buttons All, Active and Not active.

Each row shows the student's name and email, the plan name, the start and end dates, and the payment reference ("Payment ..." from Razorpay). A row that is not active says why: cancelled, marked expired, not started yet, or ended.

There is no Payments page. The only payment figures in the console are the Paid users and Revenue numbers on the Overview (section 12), and the payment reference on each subscription. To see payments in full, use the Razorpay dashboard.

### Referrals

Every student has a referral code, shown on their "Pricing & Referral" page, with the cashback you offer: ₹49 when a friend buys the 6 Months plan and ₹99 when a friend buys the 12 Months plan. A friend types it in the "Referral code" box when they register. A code that is not a student's code is refused on the register form.

Open Referrals to see who joined with whose code. Each student who referred someone has a card with their name, code, email and mobile number, and under it the friends who joined.

- "Has not bought a plan yet": the friend registered but has not paid. It does not count yet.
- "Has bought a plan: counts": the friend has bought a plan. Every such friend counts; there is no limit.

The platform does not pay or reward anyone. You pay the cashback yourself, outside the platform. When you have paid it, press "Mark cashback paid" on that friend's line, so you know it is settled. "Undo cashback paid" removes the mark.

If a friend's payment is refunded and marked refunded (section 8), that friend no longer counts.

## 8. Refunds

The platform does not refund by itself. A refund is done by hand, in two places.

1. Open the Razorpay dashboard, find the payment (by its payment id or the student's email), and refund it there.
2. A refund does not end the student's plan. The plan keeps running until its end date. The console has no button to end or cancel a plan. If a plan must end, ask the developer.
3. The payment must then be marked as refunded in the platform's database. Until it is, the Revenue figure on the Overview still counts the money, and the payment could in some cases still be used to start a plan. There is no screen for this in the console. Only the developer, or whoever holds the login for the platform's database, can do it. Send them the Razorpay payment id.

The developer's steps are in `docs/DEPLOYMENT.md`, section 6.

A student who buys a plan they already have (some plans can be bought only once per person; the same email, written in a different way, counts as the same person) is charged, but gets no second plan. The student is told to contact you with the payment id. Refund that payment in Razorpay and have it marked as refunded, as above.

## 9. A student paid but has no plan

What the student sees: after paying, the page first says "Payment received, activating your plan...", then "Payment received. Your plan is active until (date)." If something goes wrong, the student sees one of these instead, with a payment id:

- "We received your payment but could not confirm it yet. Press Try again."
- "You were signed out before your payment could be confirmed. Your payment was received. Log in again, and if your plan is not active then, keep this payment id and contact us."
- A message that says "If money was taken, keep this payment id and contact us".

The platform is built so that the plan normally starts by itself, because Razorpay sends the platform a message when a payment succeeds. So first wait a few minutes.

There is NO admin page for a payment that has no plan. What to do:

1. Ask the student for the payment id and their email.
2. Open Students and search for the email. If the plan shows Active, the problem is solved.
3. If it shows "No plan", open the Razorpay dashboard and find the payment. If Razorpay does not show it as paid (captured), no plan is owed yet. Tell the student.
4. If it is paid and still no plan after several minutes, send the developer the payment id and the student's email. The developer fixes it in the database.
5. If the student should instead be refunded, follow section 8.

## 10. Question reports

Students can report a question that looks wrong. Open Reports. The links Open, Resolved and Dismissed show how many reports are in each state.

1. Open reports are listed oldest first. Each shows the student's reason and the question.
2. Press "Edit question" to open the question and fix it.
3. When the question is fixed, press "Resolve". If the report is not a real problem, press "Dismiss".
4. Resolved and dismissed reports stay in their lists with the name of the admin and the date.

Note: correcting the correct answer of a question does not change the marks of practice sessions and tests that students have already finished. Students see a note instead.

## 11. Blogs

Open Blogs. The list shows each post as Draft or Published, with its dates, and the buttons Publish (or Unpublish) and Delete.

To write a post:

1. Press "New post".
2. Fill in the Title (up to 150 characters), the Summary (one short paragraph, up to 300 characters, shown on the list and the homepage) and the Text (up to 60,000 characters).
3. Choose a Status: Draft or Published.
4. Press "Create post".

The address of a post is made from its title when it is created. It does not change if you edit the title later. Two posts cannot have the same, or almost the same, title.

To edit, click the post's title, change it and press "Save changes". Under the form, "Preview of the saved post" shows how the text reads on the site, as last saved. Use this to check a draft, because visitors cannot open a draft. If the post was changed somewhere else after you opened the page, your save is refused and you must reload and try again.

Unpublish hides a post from visitors and keeps it. Delete removes it for good, after you confirm.

How to format the text (plain text only):

- Leave a blank line between paragraphs.
- Start a line with `## ` for a heading, or `### ` for a smaller heading.
- Start a line with `- ` for a bullet, or `1. ` for a numbered item.
- Put `**` on both sides of words to make them bold.
- A table is lines that start with `|`: a header row, a row of dashes (`| --- | --- |`), then the rows, with cells separated by `|`. A table can have up to 12 columns.
- Links, pictures and HTML are not supported. They show exactly as typed.

## 12. The Overview page

The Overview shows figures for the whole platform. They are read fresh each time.

| Figure | What it counts |
|---|---|
| Registered users | Students. Admins are not counted. |
| Paid users | Students with at least one payment marked paid. |
| Active subscriptions | Students whose plan is running now. |
| Revenue | The total of payments marked paid. A payment you refunded in Razorpay is taken out of this total only after it has been marked refunded (section 8). |
| Questions attempted | Questions answered, in practice sessions and tests that are finished. |
| Average accuracy | The share of those answers that were right, among right and wrong answers. |

Under "Tests", each test shows its number of finished attempts (and how many timed out), the Average marks and the Average time.

- The Average marks are worked out the way a student's marks are: +4 for a correct answer, -1 for a wrong one, 0 for a skipped one. "212.5 of 500" means the finished attempts scored 212.5 marks on average, out of 500. The figure can be below zero.
- The Average time counts only the attempts that were handed in.
- A test left open past its time counts as timed out only once its student next opens the site, so the newest attempts may be missing.
- A test that nobody has finished shows "No attempts yet". The list shows at most 200 tests, the ones with the most attempts first.

## 13. What the console cannot do

- Create or change plans and prices. There is no plan screen. This is done in the database by the developer.
- Show a list of payments, or mark a payment as refunded. See sections 8 and 9.
- End, cancel or extend a student's plan.
- Add or remove admins.
- Create, edit or delete students, or reset a student's password. You can only change or release a mobile number.
- Add pictures anywhere: not in questions, explanations, tests or blog posts.
- Add links in blog posts.
- Delete a test (you can only unpublish it).
- Add a previous year paper, add a question to one, or change a paper's length or time. The developer loads the papers.
- Show who downloaded the student file, or a history of mobile number changes.
- Create subjects or chapters from the bulk upload.
- Upload more than 5,000 questions or 5 MB in one file.
- Change the length or marking of a test. Every test is the GPAT pattern.
- Show what an individual student answered. The console shows combined figures only.
