// Creates (or removes) the accounts and data for the client demo (W3-06, docs/DEMO.md).
//
//   node --env-file=.env.local scripts/demo-accounts.mjs create --yes
//   node --env-file=.env.local scripts/demo-accounts.mjs remove --yes
//
// What it makes: one demo admin and two demo students with an active plan (there are no
// payments yet, so the plan is a paid payment row and a subscription row), two
// published demo tests, and some history for the first student (finished practice
// sessions, a finished test, bookmarks, an open report) so the dashboard and the admin
// reports page are not empty. The second student starts from nothing, to show the
// first-time experience. Everything is made through the app's own database functions
// where there is one, so it looks like real use.
//
// Passwords are generated here, printed once, and never stored anywhere. The accounts
// use fixed example.test addresses so the script can find and reset them. `create`
// starts with `remove`, so running it again resets the demo. `remove` deletes only the
// accounts listed below, their rows, tests whose title starts with "Demo: ", and questions
// whose text starts with "[Demo] " (the sample upload file, docs/demo-import.csv).
//
// It uses the secret key: run it only against the project the demo will use, and never
// in a place where its output is logged.
import { randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const ACCOUNTS = {
  admin: {
    email: "demo.admin@example.test",
    name: "Demo Admin",
    mobile: "+919990000001",
  },
  student1: {
    email: "demo.student1@example.test",
    name: "Demo Student",
    mobile: "+919990000002",
  },
  student2: {
    email: "demo.student2@example.test",
    name: "New Student",
    mobile: "+919990000003",
  },
};
const TEST_PREFIX = "Demo: ";
const PLAN_DAYS = 60;

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secret = process.env.SUPABASE_SECRET_KEY;
const [command] = process.argv.slice(2);
const confirmed = process.argv.includes("--yes");

if (!url || !secret || !["create", "remove"].includes(command)) {
  console.error(
    "Usage: node --env-file=.env.local scripts/demo-accounts.mjs <create|remove> --yes",
  );
  process.exit(2);
}
const host = new URL(url).host;
// Before anything is touched: which project the secret key in the environment is for.
console.log(`Project: ${host}`);
if (!confirmed) {
  console.error(
    `This would ${command} the demo data in ${host}. Check that this is the project the demo uses, then add --yes to go on.`,
  );
  process.exit(2);
}

const db = createClient(url, secret, { auth: { persistSession: false } });
const fail = (what, error) => {
  throw new Error(`${what}: ${error?.code ?? error?.message ?? "failed"}`);
};

const password = () => `${randomBytes(9).toString("base64url")}-x9A`;
const demoEmails = Object.values(ACCOUNTS).map((a) => a.email);

// Every user, page by page: the demo accounts must be found however many users exist.
async function allUsers() {
  const users = [];
  for (let page = 1; ; page += 1) {
    const { data, error } = await db.auth.admin.listUsers({
      page,
      perPage: 1000,
    });
    if (error) fail("listing users", error);
    users.push(...data.users);
    if (data.users.length < 1000) return users;
  }
}

async function remove() {
  const demoUsers = (await allUsers()).filter((u) =>
    demoEmails.includes(u.email),
  );
  for (const user of demoUsers) {
    // Attempts and reports go with the user; payments and subscriptions do not.
    for (const table of ["attempts", "subscriptions", "payments"]) {
      const cleared = await db.from(table).delete().eq("user_id", user.id);
      if (cleared.error)
        fail(`clearing ${table} of ${user.email}`, cleared.error);
    }
    const gone = await db.auth.admin.deleteUser(user.id);
    if (gone.error) fail(`deleting ${user.email}`, gone.error);
  }
  // A demo test someone else has taken cannot be deleted: hide it instead.
  const { data: tests, error: testsError } = await db
    .from("tests")
    .select("id, title")
    .like("title", `${TEST_PREFIX}%`);
  if (testsError) fail("listing tests", testsError);
  let hidden = 0;
  for (const test of tests) {
    const { error: deleteError } = await db
      .from("tests")
      .delete()
      .eq("id", test.id);
    if (deleteError?.code === "23503") {
      const hide = await db
        .from("tests")
        .update({ is_published: false })
        .eq("id", test.id);
      if (hide.error) fail(`hiding test ${test.title}`, hide.error);
      hidden += 1;
    } else if (deleteError) {
      fail(`deleting test ${test.title}`, deleteError);
    }
  }
  // Questions imported from docs/demo-import.csv ("[Demo] " in the text). One that a
  // student has practised cannot be deleted: it is set to draft instead.
  const { data: imported, error: importedError } = await db
    .from("questions")
    .select("id")
    .like("stem", "[Demo] %");
  if (importedError) fail("listing imported demo questions", importedError);
  let drafted = 0;
  for (const question of imported) {
    const { error: deleteError } = await db
      .from("questions")
      .delete()
      .eq("id", question.id);
    if (deleteError?.code === "23503") {
      const draft = await db
        .from("questions")
        .update({ status: "draft" })
        .eq("id", question.id);
      if (draft.error) {
        fail("setting an imported demo question to draft", draft.error);
      }
      drafted += 1;
    } else if (deleteError) {
      fail("deleting an imported demo question", deleteError);
    }
  }
  console.log(
    `Removed ${demoUsers.length} demo account(s) and ${tests.length - hidden} demo test(s)` +
      (hidden
        ? `; ${hidden} demo test(s) already taken by others were unpublished.`
        : ".") +
      (imported.length
        ? ` ${imported.length - drafted} imported demo question(s) removed` +
          (drafted ? `, ${drafted} set to draft.` : ".")
        : ""),
  );
}

async function makeUser(account, role, plan) {
  const pass = password();
  const { data, error } = await db.auth.admin.createUser({
    email: account.email,
    password: pass,
    email_confirm: true,
    user_metadata: { full_name: account.name, mobile: account.mobile },
  });
  if (error) fail(`creating ${account.email}`, error);
  const id = data.user.id;
  if (role === "admin") {
    const up = await db.from("profiles").update({ role: "admin" }).eq("id", id);
    if (up.error) fail("making the admin", up.error);
  } else {
    // There are no payments yet: a paid payment and the subscription it activated.
    const day = 86_400_000;
    const { data: pay, error: payError } = await db
      .from("payments")
      .insert({
        user_id: id,
        plan_id: plan.id,
        razorpay_order_id: `demo_${randomBytes(8).toString("hex")}`,
        amount_paise: plan.price_paise,
        status: "paid",
        paid_at: new Date().toISOString(),
      })
      .select("id")
      .single();
    if (payError) fail("creating the payment", payError);
    const sub = await db.from("subscriptions").insert({
      user_id: id,
      plan_id: plan.id,
      payment_id: pay.id,
      status: "active",
      starts_at: new Date(Date.now() - day).toISOString(),
      ends_at: new Date(Date.now() + PLAN_DAYS * day).toISOString(),
    });
    if (sub.error) fail("creating the subscription", sub.error);
  }
  return { id, email: account.email, password: pass };
}

// The keys of the questions of an attempt, in the order they were given.
async function questionsAndKeys(attemptId) {
  const { data: rows, error } = await db
    .from("attempt_questions")
    .select("question_id, position")
    .eq("attempt_id", attemptId)
    .order("position");
  if (error) fail("reading the attempt", error);
  const { data: keys, error: keyError } = await db
    .from("question_solutions")
    .select("question_id, correct_option")
    .in(
      "question_id",
      rows.map((r) => r.question_id),
    );
  if (keyError) fail("reading the keys", keyError);
  const key = Object.fromEntries(
    keys.map((k) => [k.question_id, k.correct_option]),
  );
  return rows.map((r) => ({ id: r.question_id, key: key[r.question_id] }));
}
const wrongOption = (key) => (key === "A" ? "B" : "A");

// A finished practice session: `plan` says right or wrong for the first questions, the
// rest are skipped.
async function practiceSession(userId, count, plan, subjectId = null) {
  const { data: attempt, error } = await db.rpc("start_practice_attempt", {
    p_user_id: userId,
    p_count: count,
    ...(subjectId ? { p_subject_id: subjectId } : {}),
  });
  if (error) fail("starting a practice session", error);
  const questions = await questionsAndKeys(attempt);
  for (const [i, how] of plan.slice(0, questions.length).entries()) {
    const q = questions[i];
    const { error: answerError } = await db.rpc("record_practice_answer", {
      p_user_id: userId,
      p_attempt_id: attempt,
      p_question_id: q.id,
      p_selected: how === "right" ? q.key : wrongOption(q.key),
    });
    if (answerError) fail("answering", answerError);
  }
  const done = await db.rpc("finish_practice_attempt", {
    p_user_id: userId,
    p_attempt_id: attempt,
  });
  if (done.error) fail("finishing a practice session", done.error);
}

async function create() {
  await remove();

  const { data: plan, error: planError } = await db
    .from("plans")
    .select("id, price_paise")
    .eq("is_active", true)
    .order("display_order")
    .limit(1)
    .single();
  if (planError)
    fail("finding a plan (run supabase/seed.sql first)", planError);

  // The subjects that have published questions, in display order: the demo test and the
  // practice sessions are built from them, so it also works with a small or odd bank.
  const { data: activeSubjects, error: subjectsError } = await db
    .from("subjects")
    .select("id")
    .eq("is_active", true)
    .order("display_order");
  if (subjectsError) fail("listing subjects", subjectsError);
  const published = async (extra) => {
    let query = db
      .from("questions")
      .select("id, chapters!inner(is_active), subjects!inner(is_active)", {
        count: "exact",
        head: true,
      })
      .eq("status", "published")
      .eq("chapters.is_active", true)
      .eq("subjects.is_active", true);
    if (extra) query = extra(query);
    const { count, error } = await query;
    if (error) fail("counting questions", error);
    return count ?? 0;
  };
  const counts = await Promise.all(
    activeSubjects.map((s) => published((q) => q.eq("subject_id", s.id))),
  );
  const withQuestions = activeSubjects
    .map((s, i) => ({ id: s.id, count: counts[i] }))
    .filter((s) => s.count > 0);
  if (withQuestions.length === 0) {
    throw new Error(
      "There are no published questions yet: import or seed some first.",
    );
  }
  const subject = withQuestions[0];
  const inSubject = subject.count;
  const inBank = await published();

  const sprintCount = Math.min(5, inSubject);
  const mockCount = Math.min(10, inBank);
  const tests = [
    {
      title: `${TEST_PREFIX}Subject sprint`,
      description: "A short test on one subject.",
      test_type: "subject",
      subject_id: subject.id,
      duration_minutes: 10,
      question_count: sprintCount,
    },
    {
      title: `${TEST_PREFIX}Mixed mock`,
      description: "A timed mock across every subject.",
      test_type: "mock",
      subject_id: null,
      duration_minutes: 20,
      question_count: mockCount,
    },
  ];
  const { data: madeTests, error: testsError } = await db
    .from("tests")
    .insert(tests.map((t) => ({ ...t, is_published: true })))
    .select("id, title");
  if (testsError) fail("creating the demo tests", testsError);
  const sprint = madeTests.find((t) => t.title.endsWith("Subject sprint"));

  const admin = await makeUser(ACCOUNTS.admin, "admin");
  const student1 = await makeUser(ACCOUNTS.student1, "student", plan);
  const student2 = await makeUser(ACCOUNTS.student2, "student", plan);

  // History for the first student, so the dashboard has something to show.
  await practiceSession(student1.id, Math.min(6, inBank), [
    "right",
    "right",
    "wrong",
    "right",
    "right",
  ]);
  const { data: attempt, error: startError } = await db.rpc(
    "start_test_attempt",
    {
      p_user_id: student1.id,
      p_test_id: sprint.id,
    },
  );
  if (startError) fail("starting the demo test", startError);
  const questions = await questionsAndKeys(attempt);
  const submitted = await db.rpc("submit_test_attempt", {
    p_user_id: student1.id,
    p_attempt_id: attempt,
    p_answers: questions.slice(0, 4).map((q, i) => ({
      question_id: q.id,
      selected: i === 2 ? wrongOption(q.key) : q.key,
      marked: i === 1,
    })),
  });
  if (submitted.error) fail("submitting the demo test", submitted.error);
  const second = withQuestions.find((s) => s !== subject && s.count >= 3);
  if (second) {
    await practiceSession(
      student1.id,
      3,
      ["right", "wrong", "right"],
      second.id,
    );
  }

  // A bookmark and an open report, so the admin has something to resolve.
  const { data: some, error: someError } = await db
    .from("questions")
    .select("id")
    .eq("status", "published")
    .limit(2);
  if (someError) fail("choosing questions to bookmark", someError);
  const saved = await db
    .from("bookmarks")
    .insert(some.map((q) => ({ user_id: student1.id, question_id: q.id })));
  if (saved.error) fail("creating the bookmarks", saved.error);
  const report = await db.from("question_reports").insert({
    user_id: student1.id,
    question_id: some[0].id,
    reason: "The explanation is hard to follow. Could it show the steps?",
  });
  if (report.error) fail("creating the report", report.error);

  console.log(
    `Demo data is ready in ${host}. Passwords are shown once and are not stored:\n`,
  );
  for (const [label, who] of [
    ["Admin", admin],
    ["Student (has history)", student1],
    ["Student (new)", student2],
  ]) {
    console.log(`  ${label.padEnd(22)} ${who.email}   ${who.password}`);
  }
  console.log(
    `\nThe plans run ${PLAN_DAYS} days. Log each account in on ONE browser only (a second login signs the first one out).`,
  );
}

try {
  if (command === "remove") await remove();
  else await create();
} catch (error) {
  console.error(`Failed: ${error.message}`);
  process.exit(1);
}
