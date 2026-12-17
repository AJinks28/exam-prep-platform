import { runAll } from "./helpers/cleanup";
import { expect, test, type Page } from "@playwright/test";
import {
  about,
  faq,
  finalCta,
  guidesSection,
  hero,
  howItWorks,
  navLinks,
  pricingSection,
  subjectsSection,
  testimonials,
} from "../src/content/home";
import { formatDuration, formatRupees } from "../src/lib/format";
import { adminClient, NAME_PREFIX, type Admin } from "./helpers/admin";
import { openSession } from "./helpers/app";
import { createUser, deleteUser, type TestUser } from "./helpers/users";
import { createWorld, deleteWorld, type World } from "./helpers/world";

// The homepage (AC-HOME-01, 02, 03; section 14). Before W5-02 it was checked by hand in
// Week 1 only, and the header and footer have changed since. The titles are read from
// src/content/home.ts, so the client replacing the placeholder text does not break the
// spec, but removing a section does.
// The tests run in order and share fixtures: run the whole file, not one test of it.
// The guides section is there only when one of its posts is published (R2-03), so the
// list follows the database: the homepage is checked in both states.
const sectionTitles = (hasGuides: boolean) => [
  about.title,
  howItWorks.title,
  subjectsSection.title,
  pricingSection.title,
  testimonials.title,
  faq.title,
  ...(hasGuides ? [guidesSection.title] : []),
  finalCta.title,
];

// The plans' buttons say "Get 3 months" and so on (R2-04).
const PLAN_BUTTON = /^Get /;

async function overflow(page: Page) {
  return page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
}

test.describe("homepage: a visitor", () => {
  let admin: Admin;
  let world: World;
  let planId: string;
  const planName = () => `${NAME_PREFIX}${world.tag} plan`;

  test.beforeAll(async () => {
    admin = adminClient();
    world = await createWorld(admin, 1);
    const { data, error } = await admin
      .from("plans")
      .insert({
        name: `${NAME_PREFIX}${world.tag} plan`,
        description: `Plan description ${world.tag}`,
        price_paise: 12345,
        duration_days: 45,
        display_order: 999_999,
      })
      .select("id")
      .single();
    if (error) throw new Error(`creating a plan: ${error.code}`);
    planId = data.id;
  });

  test.afterAll(async () => {
    await runAll([
      async () => {
        if (!planId) return;
        const { error } = await admin.from("plans").delete().eq("id", planId);
        if (error) throw new Error(`deleting the plan: ${error.code}`);
      },
      async () => world && (await deleteWorld(admin, world.subjectId)),
    ]);
  });

  test("every section of section 14 is there, in order, under one h1", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      hero.title,
    );
    await expect(
      page.getByRole("link", { name: hero.primaryCta }).first(),
    ).toBeVisible();
    // The second button, which led to the same place, is gone (DEC-86).
    await expect(
      page.getByRole("link", { name: "Buy Subscription" }),
    ).toHaveCount(0);
    const { count, error } = await admin
      .from("blog_posts")
      .select("id", { count: "exact", head: true })
      .eq("is_published", true)
      .in(
        "slug",
        guidesSection.items.map((item) => item.slug),
      );
    if (error) throw new Error(`counting the posts: ${error.code}`);
    await expect(page.locator("main h2")).toHaveText(
      sectionTitles((count ?? 0) > 0),
    );
    // The section anchors the header menu points at (the Blog link is a page, not an anchor).
    for (const link of navLinks.filter((l) => l.href.startsWith("/#"))) {
      const id = link.href.replace("/#", "");
      await expect(page.locator(`#${id}`), link.href).toBeVisible();
    }
    // The header (logo, nav, Log in, Start free) and the footer (the eight legal links).
    await expect(
      page.getByRole("banner").getByRole("link", { name: "Log in" }),
    ).toBeVisible();
    await expect(
      page.getByRole("banner").getByRole("link", { name: hero.primaryCta }),
    ).toBeVisible();
    await expect(
      page.getByRole("contentinfo").getByRole("navigation", { name: "Legal" }),
    ).toBeVisible();
  });

  test("the skip link is the first thing a keyboard reaches, and it works", async ({
    page,
  }) => {
    await page.goto("/");
    await page.keyboard.press("Tab");
    const skip = page.getByRole("link", { name: "Skip to content" });
    await expect(skip).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/#main$/);
  });

  test("nothing makes the page scroll sideways at 320, 360, 768 and 1280 px", async ({
    page,
  }) => {
    for (const width of [320, 360, 768, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/");
      await page.getByRole("heading", { level: 1 }).waitFor();
      expect(await overflow(page), `${width}px`).toBeLessThanOrEqual(0);
    }
  });

  test("each question of the FAQ opens and closes", async ({ page }) => {
    await page.goto("/");
    for (const item of faq.items) {
      const details = page
        .locator("details")
        .filter({ hasText: item.question });
      await expect(details, item.question).toHaveJSProperty("open", false);
      await details.locator("summary").click();
      await expect(details, item.question).toHaveJSProperty("open", true);
      await expect(details.getByText(item.answer)).toBeVisible();
      await details.locator("summary").click();
      await expect(details, item.question).toHaveJSProperty("open", false);
    }
  });

  test("on a phone the section menu opens, lists the sections, and closes on a tap, Escape or a link", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto("/");
    const open = page.getByRole("button", { name: "Open menu" });
    const menu = page.getByRole("navigation", { name: "Sections" });
    await expect(menu).toHaveCount(0);
    await expect(open).not.toHaveAttribute("aria-controls", /.+/);

    // A tap before React has attached its handlers does nothing: tap again until it opens.
    await expect(async () => {
      await open.click();
      await expect(menu).toBeVisible({ timeout: 1000 });
    }).toPass();
    await expect(menu.getByRole("link")).toHaveText(
      navLinks.map((link) => link.label),
    );
    await expect(
      page.getByRole("button", { name: "Close menu" }),
    ).toHaveAttribute("aria-controls", "mobile-nav");

    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);

    await open.click();
    // A tap on the page below the menu, which covers the top of the page.
    await page.mouse.click(180, 790);
    await expect(menu).toHaveCount(0);

    await open.click();
    await menu.getByRole("link", { name: "Pricing" }).click();
    await expect(menu).toHaveCount(0);
    await expect(page).toHaveURL(/#pricing$/);
  });

  test("a visitor's buttons all lead to registration, and the header offers Log in and Start free", async ({
    page,
  }) => {
    await page.goto("/");
    const cta = [
      page.getByRole("link", { name: hero.primaryCta }),
      page.getByRole("link", { name: PLAN_BUTTON }),
    ];
    for (const link of cta) {
      for (const each of await link.all()) {
        await expect(each).toHaveAttribute("href", "/register");
      }
    }
    const choose = page.getByRole("link", { name: PLAN_BUTTON });
    expect(await choose.count()).toBeGreaterThan(0);
    for (const each of await choose.all()) {
      await expect(each).toHaveAttribute("href", "/register");
    }
    await expect(
      page.getByRole("banner").getByRole("link", { name: "Log in" }),
    ).toHaveAttribute("href", "/login");
    await expect(
      page.getByRole("banner").getByRole("link", { name: hero.primaryCta }),
    ).toHaveAttribute("href", "/register");
  });

  test("the subjects are the active subjects of the database, and a deactivated one disappears (AC-HOME-03)", async ({
    page,
  }) => {
    const titles = () =>
      page.locator('#subjects [data-slot="card-title"]').allTextContents();
    const active = async () => {
      const { data } = await admin
        .from("subjects")
        .select("name")
        .eq("is_active", true)
        // The previous-year subject holds papers and is not listed (DEC-81).
        .eq("is_previous_year", false);
      return (data ?? []).map((row) => row.name).sort();
    };

    await page.goto("/");
    expect((await titles()).sort()).toEqual(await active());
    expect(await titles()).toContain(world.subjectName);

    await admin
      .from("subjects")
      .update({ is_active: false })
      .eq("id", world.subjectId);
    try {
      await page.reload();
      expect(await titles()).not.toContain(world.subjectName);
      expect((await titles()).sort()).toEqual(await active());
    } finally {
      await admin
        .from("subjects")
        .update({ is_active: true })
        .eq("id", world.subjectId);
    }
  });

  test("the plans come from the database, with rupees and the plan's length, and a deactivated one disappears (AC-HOME-03)", async ({
    page,
  }) => {
    await page.goto("/");
    // The plans' cards (release 2), not the free card next to them.
    const cards = page.locator("#pricing [data-plan-card]");
    const { data: plans } = await admin
      .from("plans")
      .select("name, description, price_paise, duration_days")
      .eq("is_active", true);
    expect(plans?.length ?? 0).toBeGreaterThan(0);
    await expect(cards).toHaveCount(plans?.length ?? 0);
    for (const plan of plans ?? []) {
      const card = cards.filter({ hasText: plan.name });
      await expect(card, plan.name).toContainText(
        formatRupees(plan.price_paise),
      );
      await expect(card, plan.name).toContainText(
        `for ${formatDuration(plan.duration_days)}`,
      );
      if (plan.description) await expect(card).toContainText(plan.description);
    }
    // The plan this file added, as its numbers say: 12345 paise, 45 days.
    const mine = cards.filter({ hasText: planName() });
    await expect(mine).toContainText("₹123.45");
    await expect(mine).toContainText("for 45 days");

    await admin.from("plans").update({ is_active: false }).eq("id", planId);
    try {
      await page.reload();
      await expect(page.locator("#pricing")).not.toContainText(planName());
    } finally {
      await admin.from("plans").update({ is_active: true }).eq("id", planId);
    }
  });
});

// Each kind of signed-in user sees their own buttons (AC-HOME-02): a student is sent to
// the plans page, an admin to the console, and the header names the right place.
test.describe("homepage: signed in", () => {
  let admin: Admin;
  let student: TestUser;
  let adminUser: TestUser;
  let studentPage: Page;
  let adminPage: Page;
  const closers: (() => Promise<void>)[] = [];

  test.beforeAll(async ({ browser }) => {
    admin = adminClient();
    student = await createUser(admin, { plan: "none" });
    adminUser = await createUser(admin, { role: "admin" });
    const s = await openSession(browser, student);
    const a = await openSession(browser, adminUser);
    studentPage = s.page;
    adminPage = a.page;
    closers.push(
      async () => void (await s.context.close()),
      async () => void (await a.context.close()),
    );
  });

  test.afterAll(async () => {
    await runAll([
      ...closers.map((close) => async () => close()),
      async () => student && (await deleteUser(admin, student.id)),
      async () => adminUser && (await deleteUser(admin, adminUser.id)),
    ]);
  });

  // "Start free" leads a student to the dashboard and the plans' buttons to the
  // pricing page (DEC-86); an admin's all lead to the console.
  for (const [who, start, plans, headerLink] of [
    ["student", "/dashboard", "/subscribe", "Dashboard"],
    ["admin", "/admin", "/admin", "Admin"],
  ] as const) {
    test(`${who === "admin" ? "an" : "a"} ${who}'s Start free leads to ${start}, the plans' buttons to ${plans}, and the header shows ${headerLink}`, async () => {
      const page = who === "student" ? studentPage : adminPage;
      await page.goto("/");
      const starts = await page
        .getByRole("link", { name: hero.primaryCta })
        .all();
      const buys = await page.getByRole("link", { name: PLAN_BUTTON }).all();
      // The headline, the free plan's card and the closing band (the header shows
      // Dashboard or Admin instead).
      expect(starts.length).toBe(3);
      expect(buys.length).toBeGreaterThan(0);
      for (const link of starts) {
        await expect(link).toHaveAttribute("href", start);
      }
      for (const link of buys) {
        await expect(link).toHaveAttribute("href", plans);
      }
      const header = page.getByRole("banner");
      await expect(
        header.getByRole("link", { name: headerLink, exact: true }),
      ).toBeVisible();
      await expect(header.getByRole("link", { name: "Log in" })).toHaveCount(0);
      await expect(
        header.getByRole("link", { name: hero.primaryCta }),
      ).toHaveCount(0);
    });
  }
});
