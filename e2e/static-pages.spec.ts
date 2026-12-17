import { runAll } from "./helpers/cleanup";
import { expect, test, type Page } from "@playwright/test";
import { adminClient, type Admin } from "./helpers/admin";
import { openSession } from "./helpers/app";
import { createUser, deleteUser, type TestUser } from "./helpers/users";

// The eight static pages (W5-01, AC-STATIC-01, DEC-67, DEC-76). The list is written out here on
// purpose: if the spec read it from the app, removing a footer link would also remove
// its test.
const PAGES = [
  { name: "About Us", path: "/about" },
  { name: "Terms & Conditions", path: "/terms" },
  { name: "Privacy Policy", path: "/privacy" },
  { name: "Cookie Policy", path: "/cookies" },
  { name: "Refund & Cancellation Policy", path: "/refund-policy" },
  { name: "Disclaimer", path: "/disclaimer" },
  { name: "Contact Us", path: "/contact" },
  {
    name: "Copyright & Intellectual Property Rights Policy",
    path: "/copyright",
  },
] as const;

// An entry by its address, not by its position: a page added to the list must not move the
// others (the list gained About Us at the front and a position pointed at the wrong page).
function pageAt(path: (typeof PAGES)[number]["path"]) {
  const entry = PAGES.find((candidate) => candidate.path === path);
  if (!entry) throw new Error(`no entry for ${path}`);
  return entry;
}

const TEMPLATE_PATHS: readonly string[] = [];

async function expectStaticPage(
  page: Page,
  entry: (typeof PAGES)[number],
  who: string,
) {
  const label = `${who}: ${entry.path}`;
  await expect(page, label).toHaveURL(new RegExp(`${entry.path}$`));
  await expect(
    page.getByRole("heading", { level: 1, name: entry.name, exact: true }),
    label,
  ).toBeVisible();
  // Every page is the client's own text or details now (DEC-85, DEC-86, DEC-87) and
  // carries no template notice.
  if (TEMPLATE_PATHS.includes(entry.path)) {
    await expect(page.getByRole("note"), label).toContainText(
      /template text.*not reviewed legal advice/i,
    );
  } else {
    await expect(page.getByRole("note"), label).toHaveCount(0);
    await expect(page.locator("main"), label).toContainText(
      "founder@pharmquest.in",
    );
  }
  // It is inside the shared marketing layout: header, main, footer.
  await expect(page.getByRole("banner"), label).toBeVisible();
  await expect(
    page.getByRole("contentinfo").getByRole("navigation", { name: "Legal" }),
    label,
  ).toBeVisible();
  await expect(page.locator("main h2").first(), label).toBeVisible();
}

// These need no login: they run even when the sign-in limit is used up (RISK-18).
test.describe("static pages: a visitor", () => {
  test("every footer link of the homepage leads to its page, as a visitor", async ({
    page,
  }) => {
    await page.goto("/");
    // Release 2: About Us and Contact Us sit in the footer's Contact column (next to the
    // email and Instagram links), the six policies in its Legal column.
    const footer = page.getByRole("contentinfo");
    const legal = footer.getByRole("navigation", { name: "Legal" });
    const contact = footer.getByRole("navigation", { name: "Contact" });
    await expect(legal.getByRole("link")).toHaveCount(PAGES.length - 2);
    for (const entry of PAGES) {
      await page.goto("/");
      const column = ["/about", "/contact"].includes(entry.path)
        ? contact
        : legal;
      await column.getByRole("link", { name: entry.name, exact: true }).click();
      await expectStaticPage(page, entry, "visitor");
    }
  });

  test("a footer link of a page leads to the other pages too", async ({
    page,
  }) => {
    await page.goto("/terms");
    await page
      .getByRole("contentinfo")
      .getByRole("link", { name: "Privacy Policy", exact: true })
      .click();
    await expectStaticPage(page, pageAt("/privacy"), "visitor from /terms");
  });
  test("the contact page shows the client's email address and Instagram page, and no placeholder", async ({
    page,
  }) => {
    await page.goto("/contact");
    const main = page.locator("main");
    await expect(
      main.getByRole("link", { name: "founder@pharmquest.in" }),
    ).toHaveAttribute("href", "mailto:founder@pharmquest.in");
    const instagram = main.getByRole("link", { name: "@pharmquest_india" });
    await expect(instagram).toHaveAttribute(
      "href",
      "https://www.instagram.com/pharmquest_india",
    );
    // A page on another site opens without handing this page to it.
    await expect(instagram).toHaveAttribute("rel", /noopener/);
    await expect(main).not.toContainText("[to be provided]");
    // No phone number, address or hours for now.
    for (const label of ["Phone", "Address", "Hours"]) {
      await expect(main.getByText(label, { exact: true })).toHaveCount(0);
    }
    await expect(main.locator('a[href^="tel:"]')).toHaveCount(0);
  });

  test("the refund page is the client's policy: its sections, and the plans as a table", async ({
    page,
  }) => {
    await page.goto("/refund-policy");
    const main = page.locator("main");
    await expect(
      main.getByRole("heading", { level: 2, name: "3. General Refund Policy" }),
    ).toBeVisible();
    await expect(
      main.getByRole("heading", { level: 3, name: "A. Duplicate Payment" }),
    ).toBeVisible();
    const table = main.getByRole("table");
    await expect(table).toHaveCount(1);
    await expect(table.getByRole("columnheader")).toHaveText([
      "Subscription",
      "Price",
    ]);
    await expect(table.getByRole("row")).toHaveCount(5);
    // Nothing of the old template text is left.
    await expect(main).not.toContainText("[");
  });

  test("every page fits a phone: nothing makes it scroll sideways", async ({
    page,
  }) => {
    for (const width of [320, 360, 390]) {
      await page.setViewportSize({ width, height: 800 });
      for (const entry of PAGES) {
        await page.goto(entry.path);
        await page.getByRole("heading", { level: 1 }).waitFor();
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        );
        expect(overflow, `${entry.path} at ${width}px`).toBeLessThanOrEqual(0);
      }
    }
  });

  test("a page that does not exist is still a 404", async ({ page }) => {
    // Control for the tests above: a missing page has no heading of its own.
    const response = await page.goto("/no-such-static-page");
    expect(response?.status()).toBe(404);
    await expect(page.getByRole("note")).toHaveCount(0);
  });
});

test.describe("static pages: signed in", () => {
  let admin: Admin;
  let student: TestUser;
  let adminUser: TestUser;
  const closers: (() => Promise<void>)[] = [];
  let studentPage: Page;
  let adminPage: Page;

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
      ...closers,
      async () => student && (await deleteUser(admin, student.id)),
      async () => adminUser && (await deleteUser(admin, adminUser.id)),
    ]);
  });

  test("a signed-in student opens every page and stays signed in", async () => {
    for (const entry of PAGES) {
      await studentPage.goto(entry.path);
      await expectStaticPage(studentPage, entry, "student");
      // Positive control: the header knows who is signed in.
      await expect(
        studentPage.getByRole("banner").getByRole("link", {
          name: "Dashboard",
        }),
        entry.path,
      ).toBeVisible();
    }
  });

  test("a signed-in admin opens every page and is not sent to the console", async () => {
    for (const entry of PAGES) {
      await adminPage.goto(entry.path);
      await expectStaticPage(adminPage, entry, "admin");
      await expect(
        adminPage
          .getByRole("banner")
          .getByRole("link", { name: "Admin", exact: true }),
        entry.path,
      ).toBeVisible();
    }
  });
});
