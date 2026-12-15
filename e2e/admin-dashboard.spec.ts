import { runAll } from "./helpers/cleanup";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../src/types/database";
import { adminClient, type Admin } from "./helpers/admin";
import { login } from "./helpers/app";
import { insertOrder } from "./helpers/payments";
import { signInClient } from "./helpers/user-client";
import {
  createUser,
  deleteUser,
  setPlan,
  type TestUser,
} from "./helpers/users";
import {
  createTest,
  createWorld,
  deleteWorld,
  type World,
} from "./helpers/world";

// The admin overview (W4-06, AC-ADM-07, AC-PAY-08, DEC-65): every figure equals a direct
// query written in the test, and a known change (a paid payment, a created and a refunded
// one that are not revenue, a finished test with a known score, a test still running)
// moves the figures by exactly that much. The database holds other people's data, so the
// checks compare with the database and with deltas, never with fixed numbers.
const PAGE_SIZE = 1000;

type Stats = {
  registered_students: number;
  paid_students: number;
  active_students: number;
  revenue_paise: number;
  questions_attempted: number;
  correct: number;
  incorrect: number;
  tests: { id: string; title: string; attempts: number; timed_out: number }[];
};

function rupees(paise: number): string {
  const whole = paise % 100 === 0;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 2,
  }).format(paise / 100);
}

// Section 8: correct over correct plus incorrect, one decimal, a perfect score only when
// nothing is wrong; 0 when nothing was answered.
function accuracy(correct: number, incorrect: number): number {
  if (correct + incorrect === 0) return 0;
  const percent = Math.round((correct / (correct + incorrect)) * 1000) / 10;
  return incorrect > 0 && percent >= 100 ? 99.9 : percent;
}

test.describe("admin dashboard", () => {
  let admin: Admin;
  let world: World;
  let testInfo: { id: string; title: string };
  let adminUser: TestUser;
  let taker: TestUser;
  let runner: TestUser;
  let outsider: TestUser;
  let adminContext: BrowserContext;
  let adminPage: Page;
  let outsiderClient: SupabaseClient<Database>;

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(180_000);
    admin = adminClient();
    world = await createWorld(admin, 6);
    testInfo = await createTest(admin, world, { questionCount: 3 });
    adminUser = await createUser(admin, { role: "admin" });
    taker = await createUser(admin, { plan: "none", label: "taker" });
    runner = await createUser(admin, { plan: "none", label: "runner" });
    outsider = await createUser(admin, { plan: "none", label: "outsider" });
    adminContext = await browser.newContext();
    adminPage = await adminContext.newPage();
    await login(adminPage, adminUser);
    await adminPage.waitForURL(/\/admin$/);
    outsiderClient = await signInClient(outsider);
  });

  test.afterAll(async () => {
    await runAll([
      async () => void (await adminContext?.close()),
      async () => {
        for (const user of [taker, runner, outsider, adminUser]) {
          if (user) await deleteUser(admin, user.id);
        }
      },
      async () => world && (await deleteWorld(admin, world.subjectId)),
    ]);
  });

  async function stats(): Promise<Stats> {
    const { data, error } = await admin.rpc("admin_dashboard_stats");
    if (error) throw new Error(`admin_dashboard_stats: ${error.code}`);
    return data as unknown as Stats;
  }

  // The number under a label on the page (the first span; the note under it is the second).
  const figure = (label: string) =>
    adminPage
      .locator("dt", { hasText: label })
      .locator("xpath=following-sibling::dd[1]/span[1]");

  // Every row of a table, a thousand at a time (PostgREST stops at a page).
  async function all<T>(
    read: (
      from: number,
      to: number,
    ) => PromiseLike<{ data: T[] | null; error: { code?: string } | null }>,
  ): Promise<T[]> {
    const rows: T[] = [];
    for (let from = 0; ; from += PAGE_SIZE) {
      const { data, error } = await read(from, from + PAGE_SIZE - 1);
      if (error) throw new Error(`reading rows: ${error.code}`);
      rows.push(...(data ?? []));
      if ((data ?? []).length < PAGE_SIZE) return rows;
    }
  }

  async function direct() {
    const students = await admin
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .eq("role", "student");
    // Revenue is every paid payment; paid users and active students are students only.
    const paid = await all((a, b) =>
      admin
        .from("payments")
        .select("user_id, amount_paise")
        .eq("status", "paid")
        .range(a, b),
    );
    const paidByStudents = await all((a, b) =>
      admin
        .from("payments")
        .select("user_id, profiles!inner(role)")
        .eq("status", "paid")
        .eq("profiles.role", "student")
        .range(a, b),
    );
    const nowIso = new Date().toISOString();
    const active = await all((a, b) =>
      admin
        .from("subscriptions")
        .select("user_id, profiles!inner(role)")
        .eq("status", "active")
        .eq("profiles.role", "student")
        .lte("starts_at", nowIso)
        .gt("ends_at", nowIso)
        .range(a, b),
    );
    const answered = (
      extra: (q: ReturnType<typeof base>) => ReturnType<typeof base>,
    ) => extra(base());
    const base = () =>
      admin
        .from("attempt_questions")
        .select("question_id, attempts!inner(status)", {
          count: "exact",
          head: true,
        })
        .in("attempts.status", ["submitted", "expired"]);
    const attempted = await answered((q) =>
      q.not("selected_option", "is", null),
    );
    const right = await answered((q) => q.eq("is_correct", true));
    const wrong = await answered((q) => q.eq("is_correct", false));
    return {
      registered: students.count ?? 0,
      paidUsers: new Set(paidByStudents.map((p) => p.user_id)).size,
      activeStudents: new Set(active.map((s) => s.user_id)).size,
      revenue: paid.reduce((sum, p) => sum + p.amount_paise, 0),
      attempted: attempted.count ?? 0,
      correct: right.count ?? 0,
      incorrect: wrong.count ?? 0,
    };
  }

  test.describe("AC-ADM-07: the figures match direct queries", () => {
    test("each figure on the page equals a query written another way", async () => {
      await adminPage.goto("/admin");
      const d = await direct();
      await expect(figure("Registered users")).toHaveText(
        d.registered.toLocaleString("en-IN"),
      );
      await expect(figure("Paid users")).toHaveText(
        d.paidUsers.toLocaleString("en-IN"),
      );
      await expect(figure("Active subscriptions")).toHaveText(
        d.activeStudents.toLocaleString("en-IN"),
      );
      await expect(figure("Revenue")).toHaveText(rupees(d.revenue));
      await expect(figure("Questions attempted")).toHaveText(
        d.attempted.toLocaleString("en-IN"),
      );
      await expect(figure("Average accuracy")).toHaveText(
        `${accuracy(d.correct, d.incorrect)}%`,
      );
      // The function and the page say the same thing.
      const s = await stats();
      expect(s.registered_students).toBe(d.registered);
      expect(s.paid_students).toBe(d.paidUsers);
      expect(s.active_students).toBe(d.activeStudents);
      expect(s.revenue_paise).toBe(d.revenue);
      expect(s.questions_attempted).toBe(d.attempted);
      // Every test the function lists has a card on the page, none more, none fewer.
      await expect(
        adminPage.locator('section[aria-labelledby="tests"] > ul > li'),
      ).toHaveCount(s.tests.length);
    });
  });

  test.describe("AC-PAY-08 and the figures after known changes", () => {
    test("a paid payment is revenue; a created and a refunded one are not", async () => {
      const before = await stats();
      const plan = (
        await admin
          .from("plans")
          .select("id, price_paise")
          .eq("is_active", true)
          .order("display_order")
          .limit(1)
          .single()
      ).data!;

      // A student with a paid payment and a running plan.
      await setPlan(admin, taker.id, "active");
      // A student with a paid payment whose plan has ended: a paid user, not an active one
      // (so the two figures differ and cannot be swapped unnoticed), and more revenue.
      await setPlan(admin, outsider.id, "expired");
      // Payments that are not revenue: one created, one refunded.
      await insertOrder(admin, runner.id, plan, "created");
      await insertOrder(admin, runner.id, plan, "refunded");

      const after = await stats();
      // Only the taker's and the outsider's paid payments are new here: the users were made
      // (and counted as registered) in beforeAll, the runner's created and refunded
      // payments are not revenue and make no paid user.
      expect(after.paid_students - before.paid_students).toBe(2);
      expect(after.active_students - before.active_students).toBe(1);
      expect(after.revenue_paise - before.revenue_paise).toBe(
        2 * plan.price_paise,
      );

      await adminPage.goto("/admin");
      await expect(figure("Revenue")).toHaveText(rupees(after.revenue_paise));
      await expect(figure("Paid users")).toHaveText(
        after.paid_students.toLocaleString("en-IN"),
      );
      await expect(figure("Active subscriptions")).toHaveText(
        after.active_students.toLocaleString("en-IN"),
      );
    });

    test("a finished test moves attempted, correct and incorrect by its answers, and a running one by nothing", async () => {
      // Starting a test needs a running plan: set up here, so this test does not depend on
      // the one before it (the two still share the world and the test they make).
      await setPlan(admin, taker.id, "active");
      await setPlan(admin, runner.id, "active");
      const before = await stats();

      // The taker answers question 1 right, question 2 wrong, skips 3, and hands in.
      const started = await admin.rpc("start_test_attempt", {
        p_user_id: taker.id,
        p_test_id: testInfo.id,
      });
      if (started.error || !started.data) throw new Error("starting the test");
      const { data: rows } = await admin
        .from("attempt_questions")
        .select("question_id, position")
        .eq("attempt_id", started.data)
        .order("position");
      const byId = new Map(world.questions.map((q) => [q.id, q]));
      const [first, second] = rows!.map((r) => byId.get(r.question_id)!);
      const submitted = await admin.rpc("submit_test_attempt", {
        p_user_id: taker.id,
        p_attempt_id: started.data,
        p_answers: [
          { question_id: first.id, selected: first.correct, marked: false },
          { question_id: second.id, selected: second.wrong, marked: false },
        ],
      });
      expect(submitted.error).toBeNull();

      // The runner starts the same test and leaves it running.
      const running = await admin.rpc("start_test_attempt", {
        p_user_id: runner.id,
        p_test_id: testInfo.id,
      });
      expect(running.error).toBeNull();

      const after = await stats();
      expect(after.questions_attempted - before.questions_attempted).toBe(2);
      expect(after.correct - before.correct).toBe(1);
      expect(after.incorrect - before.incorrect).toBe(1);
      const row = after.tests.find((t) => t.id === testInfo.id)!;
      expect(row).toMatchObject({ attempts: 1, timed_out: 0 });

      await adminPage.goto("/admin");
      await expect(figure("Questions attempted")).toHaveText(
        after.questions_attempted.toLocaleString("en-IN"),
      );
      await expect(figure("Average accuracy")).toHaveText(
        `${accuracy(after.correct, after.incorrect)}%`,
      );
      // The test's own row: one finished attempt (the running one is not counted), its
      // marks by the GPAT rule (1 right and 1 wrong of 3 questions: 4 - 1 = 3 of 12, DEC-80),
      // and a time for the one handed in.
      const card = adminPage
        .getByRole("listitem")
        .filter({ hasText: testInfo.title });
      await expect(card).toHaveCount(1);
      await expect(card).toContainText("1 attempt");
      await expect(card).not.toContainText("timed out");
      await expect(card).toContainText("Average marks 3 of 12");
      await expect(card).not.toContainText("Average score");
      await expect(card).toContainText(/Average time \d+ (s|min)/);
    });

    test("a test nobody has taken says so and shows no averages", async () => {
      const created = await createTest(admin, world, { questionCount: 3 });
      // Its own title: createTest gives every test of a world the same one.
      const untaken = { id: created.id, title: `${world.subjectName} untaken` };
      await admin
        .from("tests")
        .update({ title: untaken.title })
        .eq("id", untaken.id);
      try {
        await adminPage.goto("/admin");
        const card = adminPage
          .getByRole("listitem")
          .filter({ hasText: untaken.title });
        await expect(card).toHaveCount(1);
        await expect(card).toContainText("No attempts yet");
        await expect(card).not.toContainText("Average marks");
      } finally {
        await admin.from("tests").delete().eq("id", untaken.id);
      }
    });
  });

  test.describe("who may see it", () => {
    test("a student's own session cannot call the function", async () => {
      const call = await outsiderClient.rpc("admin_dashboard_stats");
      expect(call.error?.code).toBe("42501");
      expect(call.data).toBeNull();
    });
  });

  test.describe("layout", () => {
    test("the page fits a phone", async () => {
      await adminPage.setViewportSize({ width: 360, height: 800 });
      try {
        await adminPage.goto("/admin");
        await adminPage.getByRole("heading", { level: 1 }).waitFor();
        const overflow = await adminPage.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        );
        expect(overflow).toBeLessThanOrEqual(0);
      } finally {
        await adminPage.setViewportSize({ width: 1280, height: 720 });
      }
    });
  });
});
