import { runAll } from "./helpers/cleanup";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { adminClient, type Admin } from "./helpers/admin";
import { openSession } from "./helpers/app";
import { createUser, deleteUser, type TestUser } from "./helpers/users";
import {
  createTest,
  createWorld,
  deleteWorld,
  type World,
} from "./helpers/world";

// The review of a finished test, ten questions a page, with selecting, copying and
// printing blocked (release 2, R2-07, D5). A twelve-question test, all skipped, makes two
// pages: 1 to 10 and 11 to 12.
test.describe("results review: pages and copy blocking (R2-07)", () => {
  let admin: Admin;
  let world: World;
  let student: TestUser;
  let context: BrowserContext;
  let page: Page;
  let attemptId = "";

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(180_000);
    admin = adminClient();
    world = await createWorld(admin, 12);
    student = await createUser(admin);
    const testRow = await createTest(admin, world, { questionCount: 12 });
    const started = await admin.rpc("start_test_attempt", {
      p_user_id: student.id,
      p_test_id: testRow.id,
    });
    if (started.error || !started.data) throw new Error("starting the test");
    attemptId = started.data;
    const submitted = await admin.rpc("submit_test_attempt", {
      p_user_id: student.id,
      p_attempt_id: attemptId,
    });
    if (submitted.error) throw new Error("submitting the test");
    ({ context, page } = await openSession(browser, student));
  });

  test.afterAll(async () => {
    test.setTimeout(180_000);
    await runAll([
      async () => {
        await context?.close();
      },
      async () => {
        if (student) await deleteUser(admin, student.id);
      },
      async () => {
        if (world) await deleteWorld(admin, world.subjectId);
      },
    ]);
  });

  test("ten questions a page, Next and the page buttons move between them", async () => {
    await page.goto(`/results/${attemptId}`);
    const items = page.locator("main ol > li");
    await expect(items).toHaveCount(10);
    await expect(page.locator("main")).toContainText("Questions 1 to 10 of 12");

    const pager = page.getByRole("navigation", {
      name: "Review pages",
      exact: true,
    });
    await expect(
      pager.getByRole("button", { name: "Previous" }),
    ).toBeDisabled();
    await pager.getByRole("button", { name: "Next" }).click();
    await expect(items).toHaveCount(2);
    await expect(page.locator("main")).toContainText(
      "Questions 11 to 12 of 12",
    );
    await expect(items.first()).toContainText("11.");
    await expect(pager.getByRole("button", { name: "Next" })).toBeDisabled();

    await pager
      .getByRole("button", { name: "Questions 1 to 10", exact: true })
      .click();
    await expect(items).toHaveCount(10);
    await expect(
      pager.getByRole("button", { name: "Questions 1 to 10", exact: true }),
    ).toHaveAttribute("aria-current", "page");
  });

  test("the review cannot be selected or copied, and is left out when printed", async () => {
    await page.goto(`/results/${attemptId}`);
    const list = page.locator("main ol").first();
    await expect(list).toHaveCSS("user-select", "none");
    // A copy inside the review is cancelled.
    const cancelled = await list.evaluate((element) => {
      const event = new Event("copy", { bubbles: true, cancelable: true });
      element.querySelector("p")?.dispatchEvent(event);
      return event.defaultPrevented;
    });
    expect(cancelled).toBe(true);

    await page.emulateMedia({ media: "print" });
    try {
      await expect(list).toBeHidden();
      await expect(
        page.getByText("The review of the questions is not printed."),
      ).toBeVisible();
      // The score still prints.
      await expect(page.getByText("Score", { exact: true })).toBeVisible();
    } finally {
      await page.emulateMedia({ media: "screen" });
    }
  });
});
