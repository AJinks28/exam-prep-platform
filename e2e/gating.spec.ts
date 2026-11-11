import { runAll } from "./helpers/cleanup";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../src/types/database";
import { adminClient, type Admin } from "./helpers/admin";
import { collectResponses, markersIn, openSession } from "./helpers/app";
import { bookmarkCount, resetActivity } from "./helpers/db";
import {
  checkoutKeys,
  insertOrder,
  isAboutDaysFromNow,
  signedPayment,
} from "./helpers/payments";
import { signInClient } from "./helpers/user-client";
import {
  createUser,
  deleteUser,
  setPlan,
  setSubscription,
  type SubscriptionShape,
  type TestUser,
} from "./helpers/users";
import {
  createTest,
  createWorld,
  deleteWorld,
  type World,
} from "./helpers/world";

// Subscription gating end to end (W4-04, section 11.1, DEC-11): what a student with no plan,
// an active plan and each way a plan can fail to be active can and cannot do. Access is a
// pure function of the dates and the status, computed when the request is made, so no
// background job is needed and nothing sets the stored status 'expired'.
//
// One student, one login for the browser and one for the student's own API client (RLS
// applies to it; the admin client bypasses RLS and cannot show what a student may read).
// The plan is replaced between tests.
const DAY = 86_400_000;

const ACTIVE: SubscriptionShape = {
  status: "active",
  startsInMs: -DAY,
  endsInMs: 30 * DAY,
};

// Every way of not having access. null is no subscription at all.
const DENIED: Record<string, SubscriptionShape | null> = {
  "no plan": null,
  "a plan that ended by its date (the flag still says active)": {
    status: "active",
    startsInMs: -40 * DAY,
    endsInMs: -3 * DAY,
  },
  "a cancelled plan that is still in date": {
    status: "cancelled",
    startsInMs: -DAY,
    endsInMs: 30 * DAY,
  },
  "a plan that has not started yet": {
    status: "active",
    startsInMs: 2 * DAY,
    endsInMs: 32 * DAY,
  },
  "a plan whose flag says expired but is in date": {
    status: "expired",
    startsInMs: -DAY,
    endsInMs: 30 * DAY,
  },
};

const NO_PRACTICE = "Practice needs an active subscription.";
const NO_TESTS = "Tests need an active subscription.";

test.describe("subscription gating", () => {
  let admin: Admin;
  let world: World;
  let testId: string;
  let testTitle: string;
  let student: TestUser;
  let context: BrowserContext;
  let page: Page;
  let client: SupabaseClient<Database>;

  test.beforeAll(async ({ browser }) => {
    admin = adminClient();
    world = await createWorld(admin, 6);
    const created = await createTest(admin, world);
    testId = created.id;
    testTitle = created.title;
    student = await createUser(admin, { plan: "none" });
    ({ context, page } = await openSession(browser, student));
    client = await signInClient(student);
  });

  test.afterAll(async () => {
    await runAll([
      async () => void (await context?.close()),
      async () => student && (await deleteUser(admin, student.id)),
      async () => world && (await deleteWorld(admin, world.subjectId)),
    ]);
  });

  test.beforeEach(async () => {
    await resetActivity(admin, student.id);
    await setPlan(admin, student.id, "none");
  });

  async function apply(shape: SubscriptionShape | null) {
    if (shape) await setSubscription(admin, student.id, shape);
    else await setPlan(admin, student.id, "none");
  }

  const hasPlanAsAdmin = async () => {
    const { data, error } = await admin.rpc("has_active_subscription", {
      uid: student.id,
    });
    if (error) throw new Error(`has_active_subscription: ${error.code}`);
    return data;
  };
  const hasPlanAsStudent = async () => {
    const { data, error } = await client.rpc(
      "current_user_has_active_subscription",
    );
    if (error)
      throw new Error(`current_user_has_active_subscription: ${error.code}`);
    return data;
  };

  const everyState = Object.entries({ "an active plan": ACTIVE, ...DENIED });

  test.describe("the database", () => {
    for (const [name, shape] of everyState) {
      const granted = name === "an active plan";
      test(`${name}: ${granted ? "access" : "no access"} in the date rule, the SQL gates and RLS`, async () => {
        await apply(shape);

        expect(await hasPlanAsAdmin()).toBe(granted);
        expect(await hasPlanAsStudent()).toBe(granted);

        // The two gated starts: refused with 42501 unless the plan is active.
        const practice = await admin.rpc("start_practice_attempt", {
          p_user_id: student.id,
          p_count: 1,
          p_subject_id: world.subjectId,
        });
        const test_ = await admin.rpc("start_test_attempt", {
          p_user_id: student.id,
          p_test_id: testId,
        });
        if (granted) {
          expect(practice.error).toBeNull();
          expect(test_.error).toBeNull();
        } else {
          expect(practice.error?.code).toBe("42501");
          expect(test_.error?.code).toBe("42501");
        }

        // Question text, read as the student: all of it with an active plan, none of it
        // without. The answer key is closed to every student whatever the plan.
        const ids = world.questions.map((q) => q.id).sort();
        const { data: questions, error: questionsError } = await client
          .from("questions")
          .select("id")
          .in("id", ids);
        // The read itself works (an error would also look like "no rows").
        expect(questionsError).toBeNull();
        expect((questions ?? []).map((q) => q.id).sort()).toEqual(
          granted ? ids : [],
        );
        const { data: key, error: keyError } = await client
          .from("question_solutions")
          .select("question_id")
          .in("question_id", ids);
        // Closed to every student: refused outright, or no rows; never a row.
        expect(keyError === null || keyError.code === "42501").toBe(true);
        expect(key ?? []).toEqual([]);
        // The control: the key does exist for these questions (read as the admin).
        const { data: keyForAdmin } = await admin
          .from("question_solutions")
          .select("question_id")
          .in("question_id", ids);
        expect(keyForAdmin).toHaveLength(ids.length);
      });
    }
  });

  test.describe("the pages", () => {
    for (const [name, shape] of Object.entries(DENIED)) {
      test(`${name}: practice, tests, a test and bookmarks show the prompt`, async () => {
        await apply(shape);

        await page.goto("/practice");
        await expect(page.getByText(NO_PRACTICE)).toBeVisible();
        await expect(
          page.getByRole("link", { name: "See the plans" }),
        ).toHaveAttribute("href", "/subscribe");
        await expect(page.getByLabel("Subject", { exact: true })).toHaveCount(
          0,
        );

        await page.goto("/tests");
        await expect(page.getByText(NO_TESTS)).toBeVisible();

        await page.goto(`/tests/${testId}`);
        await expect(page.getByText(NO_TESTS)).toBeVisible();
        await expect(
          page.getByRole("button", { name: "Start the test" }),
        ).toHaveCount(0);

        await page.goto("/bookmarks");
        await expect(
          page.getByText(
            "Your plan has ended, so your bookmarks are hidden for now.",
          ),
        ).toBeVisible();
      });
    }

    test("an active plan: the same pages let the student in (the control)", async () => {
      await apply(ACTIVE);
      await page.goto("/practice");
      await expect(page.getByLabel("Subject", { exact: true })).toBeVisible();
      await expect(page.getByText(NO_PRACTICE)).toHaveCount(0);
      await page.goto("/tests");
      await expect(page.getByText(testTitle)).toBeVisible();
      await expect(page.getByText(NO_TESTS)).toHaveCount(0);
      await page.goto(`/tests/${testId}`);
      await expect(
        page.getByRole("button", { name: "Start the test" }),
      ).toBeVisible();
      await expect(page.getByText(NO_TESTS)).toHaveCount(0);
    });

    test("a plan that ends while the page is open: pressing Start gives the message, nothing starts", async () => {
      await apply(ACTIVE);
      await page.goto("/practice");
      await page
        .getByLabel("Subject", { exact: true })
        .selectOption({ label: world.subjectName });
      await page.getByLabel("Number of questions").fill("2");
      await apply(
        DENIED["a plan that ended by its date (the flag still says active)"],
      );
      await page.getByRole("button", { name: /^Start/ }).click();
      await expect(page.getByText(NO_PRACTICE)).toBeVisible();
      await expect(page).toHaveURL(/\/practice$/);

      await apply(ACTIVE);
      await page.goto(`/tests/${testId}`);
      const start = page.getByRole("button", { name: "Start the test" });
      await expect(start).toBeVisible();
      await apply(
        DENIED["a plan that ended by its date (the flag still says active)"],
      );
      await start.click();
      await expect(page.getByText(NO_TESTS)).toBeVisible();
      await expect(page).toHaveURL(new RegExp(`/tests/${testId}$`));
      const { count } = await admin
        .from("attempts")
        .select("id", { count: "exact", head: true })
        .eq("user_id", student.id);
      expect(count).toBe(0);
    });
  });

  test.describe("what a student with no active plan keeps", () => {
    test("the dashboard still shows the numbers and offers the plans", async () => {
      // One finished practice session while the plan was active.
      await apply(ACTIVE);
      const started = await admin.rpc("start_practice_attempt", {
        p_user_id: student.id,
        p_count: 2,
        p_subject_id: world.subjectId,
      });
      if (started.error || !started.data) throw new Error("starting a session");
      const { data: rows } = await admin
        .from("attempt_questions")
        .select("question_id")
        .eq("attempt_id", started.data)
        .order("position");
      const answered = await admin.rpc("record_practice_answer", {
        p_user_id: student.id,
        p_attempt_id: started.data,
        p_question_id: rows![0].question_id,
        p_selected: "A",
      });
      expect(answered.error).toBeNull();
      expect(
        (
          await admin.rpc("finish_practice_attempt", {
            p_user_id: student.id,
            p_attempt_id: started.data,
          })
        ).error,
      ).toBeNull();

      const NOT_ACTIVE = /Your plan is not active/;
      const wording: Record<string, RegExp> = {
        "no plan": /You do not have a plan yet/,
        "a plan that ended by its date (the flag still says active)":
          /Your plan ended on/,
        "a cancelled plan that is still in date": NOT_ACTIVE,
        "a plan that has not started yet": NOT_ACTIVE,
        "a plan whose flag says expired but is in date": NOT_ACTIVE,
      };
      for (const [name, text] of Object.entries(wording)) {
        await apply(DENIED[name]);
        await page.goto("/dashboard");
        await expect(page.getByText(text).first(), name).toBeVisible();
        // The numbers are the student's own and stay.
        await expect(
          page
            .locator("dt", { hasText: "MCQs attempted" })
            .locator("xpath=following-sibling::dd"),
        ).toHaveText("1");
        await page.getByRole("link", { name: "See the plans" }).click();
        await expect(page).toHaveURL(/\/subscribe$/);
      }
    });

    test("bookmarks are kept when the plan ends, hidden meanwhile, and back after renewing", async () => {
      await apply(ACTIVE);
      const question = world.questions[0];
      const saved = await admin
        .from("bookmarks")
        .insert({ user_id: student.id, question_id: question.id });
      expect(saved.error).toBeNull();

      await apply(
        DENIED["a plan that ended by its date (the flag still says active)"],
      );
      await page.goto("/bookmarks");
      await expect(
        page.getByText(
          "Your 1 saved question is kept and will show here again after you renew.",
        ),
      ).toBeVisible();
      await expect(page.getByText(question.stem)).toHaveCount(0);
      expect(await bookmarkCount(admin, student.id)).toBe(1);

      await apply(ACTIVE);
      await page.goto("/bookmarks");
      await expect(page.getByText(question.stem)).toBeVisible();
      expect(await bookmarkCount(admin, student.id)).toBe(1);
    });

    test("an open practice session cannot be answered after the plan ends, can be finished, and resumes after renewing", async () => {
      await apply(ACTIVE);
      const started = await admin.rpc("start_practice_attempt", {
        p_user_id: student.id,
        p_count: 2,
        p_subject_id: world.subjectId,
      });
      if (started.error || !started.data) throw new Error("starting a session");
      const attemptId = started.data;
      const { data: rows } = await admin
        .from("attempt_questions")
        .select("question_id")
        .eq("attempt_id", attemptId)
        .order("position");
      const [first, second] = rows!.map((r) => r.question_id);

      await apply(
        DENIED["a plan that ended by its date (the flag still says active)"],
      );
      const refused = await admin.rpc("record_practice_answer", {
        p_user_id: student.id,
        p_attempt_id: attemptId,
        p_question_id: first,
        p_selected: "A",
      });
      expect(refused.error?.code).toBe("42501");
      const { data: stored } = await admin
        .from("attempt_questions")
        .select("selected_option")
        .eq("attempt_id", attemptId);
      expect(stored).toHaveLength(2);
      expect(stored!.every((r) => r.selected_option === null)).toBe(true);

      // After renewing the same session carries on.
      await apply(ACTIVE);
      const resumed = await admin.rpc("record_practice_answer", {
        p_user_id: student.id,
        p_attempt_id: attemptId,
        p_question_id: second,
        p_selected: "A",
      });
      expect(resumed.error).toBeNull();

      // Finishing reveals nothing new (counts only), so it is not gated.
      await apply(
        DENIED["a plan that ended by its date (the flag still says active)"],
      );
      const finished = await admin.rpc("finish_practice_attempt", {
        p_user_id: student.id,
        p_attempt_id: attemptId,
      });
      expect(finished.error).toBeNull();
      expect(finished.data?.[0]).toMatchObject({ o_total: 2, o_skipped: 1 });
    });
  });

  test.describe("what no longer reaches a student whose plan ended (DEC-61)", () => {
    test("a finished test keeps its counts but not its review: nothing of the questions or the key is sent, and it returns on renewal", async () => {
      await apply(ACTIVE);
      const started = await admin.rpc("start_test_attempt", {
        p_user_id: student.id,
        p_test_id: testId,
      });
      if (started.error || !started.data) throw new Error("starting a test");
      const attemptId = started.data;
      const submitted = await admin.rpc("submit_test_attempt", {
        p_user_id: student.id,
        p_attempt_id: attemptId,
      });
      expect(submitted.error).toBeNull();

      // The control: with an active plan the review is there, and the explanations (each
      // starts with the world's marker) reach the browser.
      const whileActive = collectResponses(page);
      await page.goto(`/results/${attemptId}`);
      await expect(page.locator("main")).toContainText(world.marker);
      const shown = markersIn(await whileActive.snapshot(), world.marker);
      await whileActive.stop();
      expect(shown.length).toBeGreaterThan(0);

      await apply(
        DENIED["a plan that ended by its date (the flag still says active)"],
      );
      const afterwards = collectResponses(page);
      await page.goto(`/results/${attemptId}`);
      const main = page.locator("main");
      await expect(
        page.getByText(
          "Your plan has ended, so the review of the questions and their explanations is hidden",
        ),
      ).toBeVisible();
      // The student's own numbers stay.
      await expect(main).toContainText("of 3");
      await expect(main).toContainText("Skipped");
      await expect(
        page.getByRole("link", { name: "See the plans" }),
      ).toHaveAttribute("href", "/subscribe");
      await expect(main).not.toContainText(world.marker);
      const texts = await afterwards.stop();
      expect(markersIn(texts, world.marker)).toEqual([]);
      // Not the question text either: not on the page, not in anything it received.
      for (const question of world.questions) {
        await expect(page.getByText(question.stem)).toHaveCount(0);
        expect(texts.some((text) => text.includes(question.stem))).toBe(false);
      }

      await apply(ACTIVE);
      await page.goto(`/results/${attemptId}`);
      await expect(main).toContainText(world.marker);
    });

    test("an open practice session sends no answer key once the plan has ended", async () => {
      await apply(ACTIVE);
      const started = await admin.rpc("start_practice_attempt", {
        p_user_id: student.id,
        p_count: 2,
        p_subject_id: world.subjectId,
      });
      if (started.error || !started.data) throw new Error("starting a session");
      const attemptId = started.data;
      const { data: rows } = await admin
        .from("attempt_questions")
        .select("question_id")
        .eq("attempt_id", attemptId)
        .order("position");
      const answeredId = rows![0].question_id;
      const answeredNumber = world.questions.find(
        (q) => q.id === answeredId,
      )!.n;
      expect(
        (
          await admin.rpc("record_practice_answer", {
            p_user_id: student.id,
            p_attempt_id: attemptId,
            p_question_id: answeredId,
            p_selected: "A",
          })
        ).error,
      ).toBeNull();

      // The control: with an active plan the answered question's explanation is in what
      // the page receives (and only that one: the other is not answered).
      const whileActive = collectResponses(page);
      await page.goto(`/practice/${attemptId}`);
      await expect(page.locator("main")).toContainText(world.tag);
      expect(markersIn(await whileActive.snapshot(), world.marker)).toEqual([
        answeredNumber,
      ]);
      await whileActive.stop();

      await apply(
        DENIED["a plan that ended by its date (the flag still says active)"],
      );
      const afterwards = collectResponses(page);
      await page.goto(`/practice/${attemptId}`);
      await expect(
        page.getByText("These questions are not available right now."),
      ).toBeVisible();
      expect(markersIn(await afterwards.stop(), world.marker)).toEqual([]);
    });
  });

  test.describe("how access starts and ends", () => {
    test("access ends by the clock alone: the stored status is never changed", async () => {
      // A plan with a little time left, status active. The margin covers a slow call to
      // a database in another country and a clock a few seconds off the database's.
      await setSubscription(admin, student.id, {
        status: "active",
        startsInMs: -DAY,
        endsInMs: 15_000,
      });
      expect(await hasPlanAsStudent()).toBe(true);
      await expect
        .poll(hasPlanAsStudent, { timeout: 60_000, intervals: [500] })
        .toBe(false);

      // Nothing ran in between: the row is exactly as it was made.
      const { data } = await admin
        .from("subscriptions")
        .select("status")
        .eq("user_id", student.id);
      expect(data).toEqual([{ status: "active" }]);

      await page.goto("/practice");
      await expect(page.getByText(NO_PRACTICE)).toBeVisible();
    });

    test("a plan that starts later gives access when its date arrives, with no help", async () => {
      await setSubscription(admin, student.id, {
        status: "active",
        startsInMs: 15_000,
        endsInMs: 30 * DAY,
      });
      expect(await hasPlanAsStudent()).toBe(false);
      await expect
        .poll(hasPlanAsStudent, { timeout: 60_000, intervals: [500] })
        .toBe(true);
    });

    test("cancelling a plan ends access at once, even in date", async () => {
      await apply(ACTIVE);
      expect(await hasPlanAsStudent()).toBe(true);
      const cancelled = await admin
        .from("subscriptions")
        .update({ status: "cancelled" })
        .eq("user_id", student.id);
      expect(cancelled.error).toBeNull();
      expect(await hasPlanAsStudent()).toBe(false);
      expect(await hasPlanAsAdmin()).toBe(false);
    });

    test("buying after a plan ended restores access at once, counted from now (AC-PAY-07)", async () => {
      test.skip(
        !checkoutKeys(),
        "NEXT_PUBLIC_RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET are not set: the purchase goes through the verify route",
      );
      await apply(
        DENIED["a plan that ended by its date (the flag still says active)"],
      );
      expect(await hasPlanAsStudent()).toBe(false);

      const plan = (
        await admin
          .from("plans")
          .select("id, price_paise, duration_days")
          .eq("is_active", true)
          .order("display_order")
          .limit(1)
          .single()
      ).data!;
      const { orderId } = await insertOrder(admin, student.id, plan);
      const verified = await context.request.post("/api/payments/verify", {
        data: signedPayment(orderId, checkoutKeys()!.secret),
      });
      expect(verified.status()).toBe(200);
      const answer = await verified.json();
      // Not counted from the ended plan's past end date.
      expect(isAboutDaysFromNow(answer.endsAt, plan.duration_days)).toBe(true);

      expect(await hasPlanAsStudent()).toBe(true);
      await page.goto("/practice");
      await expect(page.getByLabel("Subject", { exact: true })).toBeVisible();
      const started = await admin.rpc("start_practice_attempt", {
        p_user_id: student.id,
        p_count: 1,
        p_subject_id: world.subjectId,
      });
      expect(started.error).toBeNull();
    });
  });
});
