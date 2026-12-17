import { randomBytes } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { guidesSection } from "../src/content/home";
import { adminClient, NAME_PREFIX, type Admin } from "./helpers/admin";
import { collectResponses, openSession } from "./helpers/app";
import { runAll } from "./helpers/cleanup";
import { createUser, deleteUser, type TestUser } from "./helpers/users";

// Blogs (item 2 of the client's revision list, DEC-78): the public list, a post and the
// homepage section for a visitor and a student, and the admin screens. Every post the suite
// makes is titled "E2E <tag> ...", so the clean-up and the startup sweep find it. The
// fixture posts are dated 2099 so they are the newest whatever else is in the database.
// The tests run in order and share fixtures: run the whole file, not one test of it.
test.describe("blogs", () => {
  const tag = randomBytes(3).toString("hex");
  const titled = (name: string) => `${NAME_PREFIX}${tag} ${name}`;
  const slugOf = (name: string) => `e2e-${tag}-${name.toLowerCase()}`;

  const alpha = titled("Alpha");
  const beta = titled("Beta");
  const wide = titled(`Wide ${"w".repeat(70)}`);
  const delta = titled("Delta");
  const draft = titled("Draft");
  const summaries = {
    alpha: `Alpha summary ${tag}`,
    beta: `Beta summary ${tag}`,
  };
  const draftMarker = `DRAFTBODY-${tag}`;
  const hostile = {
    script: "<script>window.__pwned = 1</script>",
    image: '<img src=x onerror="window.__pwned = 2">',
    link: "[a link](https://example.test/x)",
    picture: "![a picture](https://example.test/a.png)",
  };
  const alphaBody = [
    `Intro with **bold words** and ${hostile.script} typed in.`,
    "",
    "## Alpha heading",
    "",
    "### Alpha subheading",
    "",
    "- First bullet",
    "- Second **bold** bullet",
    "",
    "1. First step",
    "2. Second step",
    "",
    "| Phase | Weeks | Focus |",
    "| --- | --- | --- |",
    "| Learn | 1 to 5 | Basics |",
    "| Test | 6 to 9 | Mocks |",
    "",
    hostile.image,
    "",
    `${hostile.link} and ${hostile.picture}`,
    "",
    "Note: the closing note.",
  ].join("\n");
  const token = "t".repeat(60);
  const wideBody = [
    "u".repeat(300),
    "",
    "| a | b | c | d | e |",
    "| --- | --- | --- | --- | --- |",
    `| ${token} | ${token} | ${token} | ${token} | ${token} |`,
  ].join("\n");

  let admin: Admin;
  let adminUser: TestUser;
  let student: TestUser;
  let adminPage: Page;
  let studentPage: Page;
  let closeSessions: () => Promise<void>;

  async function insertPost(fields: {
    title: string;
    slug: string;
    summary: string;
    body: string;
    publishedAt?: string;
  }) {
    const { data, error } = await admin
      .from("blog_posts")
      .insert({
        title: fields.title,
        slug: fields.slug,
        summary: fields.summary,
        body: fields.body,
        is_published: Boolean(fields.publishedAt),
        published_at: fields.publishedAt ?? null,
        created_by: adminUser.id,
      })
      .select("id")
      .single();
    if (error) throw new Error(`creating a post: ${error.code}`);
    return data.id;
  }

  async function postBySlug(slug: string) {
    const { data, error } = await admin
      .from("blog_posts")
      .select(
        "id, title, slug, summary, body, is_published, published_at, created_by",
      )
      .eq("slug", slug)
      .maybeSingle();
    if (error) throw new Error(`reading a post: ${error.code}`);
    return data;
  }

  const status = async (page: Page, path: string) =>
    (await page.goto(path))?.status();
  const overflow = (page: Page) =>
    page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );

  test.beforeAll(async ({ browser }) => {
    admin = adminClient();
    adminUser = await createUser(admin, { role: "admin" });
    student = await createUser(admin, { plan: "none", label: "blog-student" });
    await insertPost({
      title: alpha,
      slug: slugOf("Alpha"),
      summary: summaries.alpha,
      body: alphaBody,
      // 20:00 UTC is the 3rd in India: a UTC-versus-IST mistake shows as "2 Jan 2099".
      publishedAt: "2099-01-02T20:00:00Z",
    });
    await insertPost({
      title: beta,
      slug: slugOf("Beta"),
      summary: summaries.beta,
      body: "Beta text.",
      publishedAt: "2099-01-01T10:00:00Z",
    });
    await insertPost({
      title: wide,
      slug: slugOf("Wide"),
      summary: `Wide summary ${"s".repeat(100)}`,
      body: wideBody,
      publishedAt: "2098-12-31T10:00:00Z",
    });
    // A fourth published post, so the homepage's "latest three" is a limit that is exercised.
    await insertPost({
      title: delta,
      slug: slugOf("Delta"),
      summary: "Delta summary",
      body: "Delta text.",
      publishedAt: "2097-12-31T10:00:00Z",
    });
    await insertPost({
      title: draft,
      slug: slugOf("Draft"),
      summary: "Draft summary",
      body: `${draftMarker} text.`,
    });
    const adminSession = await openSession(browser, adminUser);
    const studentSession = await openSession(browser, student);
    adminPage = adminSession.page;
    studentPage = studentSession.page;
    closeSessions = async () => {
      await adminSession.context.close();
      await studentSession.context.close();
    };
  });

  test.afterAll(async () => {
    await runAll([
      async () => closeSessions && (await closeSessions()),
      async () => {
        if (!admin) return;
        const { error } = await admin
          .from("blog_posts")
          .delete()
          .like("title", `${NAME_PREFIX}${tag}%`);
        if (error) throw new Error(`deleting the posts: ${error.code}`);
      },
      async () => student && (await deleteUser(admin, student.id)),
      async () => adminUser && (await deleteUser(admin, adminUser.id)),
    ]);
  });

  test.describe("a visitor", () => {
    test("sees the published posts newest first, with date and summary, and no draft", async ({
      page,
    }) => {
      await page.goto("/blog");
      await expect(
        page.getByRole("heading", { level: 1, name: "Blog" }),
      ).toBeVisible();
      const titles = await page.locator("main h2").allInnerTexts();
      expect(
        titles.filter((t) => t.startsWith(`${NAME_PREFIX}${tag}`)),
      ).toEqual([alpha, beta, wide, delta]);
      await expect(page.getByText(draft)).toHaveCount(0);

      const card = page.getByRole("listitem").filter({
        has: page.getByRole("link", { name: alpha, exact: true }),
      });
      await expect(card).toContainText(summaries.alpha);
      await expect(card.locator("time")).toHaveText("3 Jan 2099");
      await card.getByRole("link", { name: alpha, exact: true }).click();
      await expect(page).toHaveURL(new RegExp(`/blog/${slugOf("Alpha")}$`));
    });

    test("reads a post with its headings, lists, table and bold, under one h1", async ({
      page,
    }) => {
      expect(await status(page, `/blog/${slugOf("Alpha")}`)).toBe(200);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(alpha);
      await expect(page.locator("article time")).toHaveText("3 Jan 2099");
      await expect(page.locator("article h2")).toHaveText(["Alpha heading"]);
      await expect(page.locator("article h3")).toHaveText(["Alpha subheading"]);
      await expect(page.locator("article ul li")).toHaveText([
        "First bullet",
        "Second bold bullet",
      ]);
      await expect(page.locator("article ul li strong")).toHaveText(["bold"]);
      await expect(page.locator("article ol li")).toHaveText([
        "First step",
        "Second step",
      ]);
      await expect(page.locator("article p strong").first()).toHaveText(
        "bold words",
      );
      await expect(page.locator("article table th")).toHaveText([
        "Phase",
        "Weeks",
        "Focus",
      ]);
      await expect(page.locator("article tbody tr")).toHaveCount(2);
      await expect(
        page.locator("article tbody tr").first().locator("td"),
      ).toHaveText(["Learn", "1 to 5", "Basics"]);
      await expect(
        page.locator("article tbody tr").nth(1).locator("td"),
      ).toHaveText(["Test", "6 to 9", "Mocks"]);
      // A scrollable table is a labelled region a keyboard can reach.
      await expect(page.getByRole("region", { name: "Table" })).toHaveAttribute(
        "tabindex",
        "0",
      );
      await expect(page).toHaveTitle(new RegExp(alpha));
      await expect(page.locator('meta[name="description"]')).toHaveAttribute(
        "content",
        summaries.alpha,
      );
    });

    test("never gets markup, a link or a picture out of what an admin pasted", async ({
      page,
    }) => {
      await page.goto(`/blog/${slugOf("Alpha")}`);
      // Positive control: the same text is on the page, as text.
      for (const typed of Object.values(hostile)) {
        await expect(page.locator("article")).toContainText(typed);
      }
      await expect(page.locator("article script")).toHaveCount(0);
      await expect(page.locator("article img")).toHaveCount(0);
      await expect(page.locator("article iframe")).toHaveCount(0);
      await expect(page.locator('article a[href*="example.test"]')).toHaveCount(
        0,
      );
      // Only the page's own link ("All posts") is in the article.
      await expect(page.locator("article a")).toHaveText(["All posts"]);
      expect(
        await page.evaluate(
          () => (window as unknown as { __pwned?: number }).__pwned,
        ),
      ).toBeUndefined();
    });

    test("gets a 404 for a draft, an unknown post and an address that cannot be a post", async ({
      page,
    }) => {
      expect(await status(page, `/blog/${slugOf("Beta")}`)).toBe(200);
      for (const slug of [
        slugOf("Draft"),
        `no-such-post-${tag}`,
        "UPPER-case",
        "a--b",
        "x".repeat(150),
        "..%2Fadmin",
      ]) {
        expect(await status(page, `/blog/${slug}`), slug).toBe(404);
      }
      // A signed-in admin can read drafts in the database, but not on the public page.
      expect(await status(adminPage, `/blog/${slugOf("Draft")}`)).toBe(404);
    });

    test("sees only the client's guides on the homepage, never the suite's posts, and the Blog link in the header", async ({
      page,
    }) => {
      await page.goto("/");
      // The homepage lists three named guides (R2-03), not the latest posts: the suite's
      // posts (dated 2099) and its draft must not appear there.
      const section = page.getByRole("region", { name: guidesSection.title });
      await expect(page.getByText(alpha)).toHaveCount(0);
      await expect(page.getByText(draft)).toHaveCount(0);
      if (await section.count()) {
        for (const link of await section
          .getByRole("listitem")
          .getByRole("link")
          .all()) {
          const href = await link.getAttribute("href");
          expect(
            guidesSection.items.map((item) => `/blog/${item.slug}`),
          ).toContain(href);
        }
        await section.getByRole("link", { name: guidesSection.cta }).click();
        await expect(page).toHaveURL(/\/blog$/);
      }

      await page.goto("/");
      await page
        .getByRole("banner")
        .getByRole("link", { name: "Blog", exact: true })
        .click();
      await expect(page).toHaveURL(/\/blog$/);
    });

    test("is never sent a draft's text or an author's id in the page data", async ({
      page,
    }) => {
      const collected = collectResponses(page);
      for (const path of ["/", "/blog", `/blog/${slugOf("Alpha")}`]) {
        await page.goto(path);
      }
      const bodies = (await collected.stop()).join("\n");
      // Positive control: what is public is in what was received.
      expect(bodies).toContain(alpha);
      expect(bodies).not.toContain(draftMarker);
      expect(bodies).not.toContain(draft);
      expect(bodies).not.toContain(adminUser.id);
    });

    test("does not get a page that scrolls sideways from long words or a wide table", async ({
      page,
    }) => {
      for (const width of [360, 1280]) {
        await page.setViewportSize({ width, height: 800 });
        for (const path of [`/blog/${slugOf("Wide")}`, "/blog", "/"]) {
          await page.goto(path);
          expect(
            await overflow(page),
            `${path} at ${width}`,
          ).toBeLessThanOrEqual(0);
        }
      }
      // Positive control: the wide content is on the page.
      await page.goto(`/blog/${slugOf("Wide")}`);
      await expect(page.locator("article")).toContainText("u".repeat(300));
      await expect(page.locator("article td").first()).toHaveText(token);
    });
  });

  test.describe("a student", () => {
    test("reads the same published posts and is sent no draft or author id", async () => {
      const collected = collectResponses(studentPage);
      await studentPage.goto("/blog");
      const titles = await studentPage.locator("main h2").allInnerTexts();
      expect(
        titles.filter((t) => t.startsWith(`${NAME_PREFIX}${tag}`)),
      ).toEqual([alpha, beta, wide, delta]);
      expect(await status(studentPage, `/blog/${slugOf("Alpha")}`)).toBe(200);
      expect(await status(studentPage, `/blog/${slugOf("Draft")}`)).toBe(404);
      const bodies = (await collected.stop()).join("\n");
      expect(bodies).toContain(alpha);
      expect(bodies).not.toContain(draftMarker);
      expect(bodies).not.toContain(adminUser.id);
    });

    test("is kept out of the blog screens, and so is a visitor", async ({
      page,
    }) => {
      await studentPage.goto("/admin/blogs");
      await studentPage.waitForURL(/\/dashboard/);
      await expect(studentPage.getByText("New post")).toHaveCount(0);
      await studentPage.goto("/admin/blogs/new");
      await studentPage.waitForURL(/\/dashboard/);

      await page.goto("/admin/blogs");
      await expect(page).toHaveURL(/\/login/);
    });
  });

  test.describe("an admin", () => {
    test("sees every post with its status, and the menu has Blogs", async () => {
      await adminPage.goto("/admin/blogs");
      await expect(
        adminPage
          .getByRole("navigation", { name: "Admin" })
          .getByRole("link", { name: "Blogs" }),
      ).toBeVisible();
      const row = (title: string) =>
        adminPage.getByRole("listitem").filter({
          has: adminPage.getByRole("link", { name: title, exact: true }),
        });
      // The badge itself: the draft's TITLE contains "Draft", so a text match on the row proves nothing.
      await expect(
        row(alpha).getByText("Published", { exact: true }),
      ).toBeVisible();
      await expect(row(alpha).getByText("Draft", { exact: true })).toHaveCount(
        0,
      );
      await expect(
        row(alpha).getByRole("link", { name: "View on the site" }),
      ).toHaveAttribute("href", `/blog/${slugOf("Alpha")}`);
      await expect(
        row(draft).getByText("Draft", { exact: true }),
      ).toBeVisible();
      await expect(
        row(draft).getByText("Published", { exact: true }),
      ).toHaveCount(0);
      await expect(
        row(draft).getByRole("link", { name: "View on the site" }),
      ).toHaveCount(0);
    });

    test("sees no draft on the public list or the homepage, though the database lets them read it", async () => {
      await adminPage.goto("/blog");
      await expect(
        adminPage.getByRole("link", { name: alpha, exact: true }),
      ).toBeVisible();
      await expect(adminPage.getByText(draft)).toHaveCount(0);
      await adminPage.goto("/");
      await expect(adminPage.getByText(draft)).toHaveCount(0);
    });

    test("is refused bad input, with what was typed kept", async () => {
      await adminPage.goto("/admin/blogs/new");
      const create = adminPage.getByRole("button", { name: "Create post" });
      await create.click();
      await expect(adminPage.getByText("Enter a title.")).toBeVisible();
      await expect(adminPage.getByText("Enter a short summary.")).toBeVisible();
      await expect(
        adminPage.getByText("Enter the text of the post."),
      ).toBeVisible();

      await adminPage.getByLabel("Title", { exact: true }).fill("!!!");
      await adminPage
        .getByLabel("Summary", { exact: true })
        .fill("x".repeat(301));
      await adminPage.getByLabel("Text", { exact: true }).fill("kept body");
      await create.click();
      await expect(
        adminPage.getByText(
          "Use at least one letter or number (A to Z, 0 to 9).",
        ),
      ).toBeVisible();
      await expect(
        adminPage.getByText("Use at most 300 characters."),
      ).toBeVisible();
      await expect(adminPage.getByLabel("Title", { exact: true })).toHaveValue(
        "!!!",
      );
      await expect(adminPage.getByLabel("Text", { exact: true })).toHaveValue(
        "kept body",
      );
      await expect(adminPage).toHaveURL(/\/admin\/blogs\/new$/);
    });

    const created = titled("Created");
    const createdSlug = () => slugOf("Created");

    test("creates a draft: the slug is made from the title, the author is the admin, visitors see nothing", async ({
      page,
    }) => {
      await adminPage.goto("/admin/blogs/new");
      await adminPage.getByLabel("Title", { exact: true }).fill(created);
      await adminPage
        .getByLabel("Summary", { exact: true })
        .fill("line one\nline  two");
      await adminPage
        .getByLabel("Text", { exact: true })
        .fill("## Created heading\n\nCreated text.");
      await adminPage.getByRole("button", { name: "Create post" }).click();
      await adminPage.waitForURL(/\/admin\/blogs$/);

      const row = await postBySlug(createdSlug());
      expect(row).toMatchObject({
        title: created,
        summary: "line one line two",
        body: "## Created heading\n\nCreated text.",
        is_published: false,
        published_at: null,
        created_by: adminUser.id,
      });
      expect(await status(page, `/blog/${createdSlug()}`)).toBe(404);

      // The same title, or one that makes the same address, is refused.
      await adminPage.goto("/admin/blogs/new");
      await adminPage
        .getByLabel("Title", { exact: true })
        .fill(created.toUpperCase());
      await adminPage.getByLabel("Summary", { exact: true }).fill("another");
      await adminPage.getByLabel("Text", { exact: true }).fill("another text");
      await adminPage.getByRole("button", { name: "Create post" }).click();
      await expect(
        adminPage.getByText(
          "A post with this title or a very similar one already exists.",
        ),
      ).toBeVisible();
      await expect(adminPage.getByLabel("Text", { exact: true })).toHaveValue(
        "another text",
      );
    });

    test("edits and publishes it: the address stays, the date is set once, unpublishing and republishing keep it, and visitors follow", async ({
      page,
    }) => {
      const before = await postBySlug(createdSlug());
      expect(before).not.toBeNull();
      const id = before?.id ?? "";

      await adminPage.goto(`/admin/blogs/${id}`);
      // The preview shows the saved text as readers will see it.
      await expect(
        adminPage.getByRole("heading", { name: "Preview of the saved post" }),
      ).toBeVisible();
      await expect(
        adminPage.getByRole("heading", { level: 2, name: "Created heading" }),
      ).toBeVisible();

      // An empty text is refused and nothing is saved.
      await adminPage.getByLabel("Text", { exact: true }).fill("");
      await adminPage.getByRole("button", { name: "Save changes" }).click();
      await expect(
        adminPage.getByText("Enter the text of the post."),
      ).toBeVisible();
      expect((await postBySlug(createdSlug()))?.body).toBe(
        "## Created heading\n\nCreated text.",
      );

      const renamed = `${created} Renamed`;
      await adminPage.getByLabel("Title", { exact: true }).fill(renamed);
      await adminPage.getByLabel("Text", { exact: true }).fill("Edited text.");
      await adminPage
        .getByLabel("Status", { exact: true })
        .selectOption("published");
      await adminPage.getByRole("button", { name: "Save changes" }).click();
      // The confirmation itself: getByText("Saved.") would also match the Status hint.
      await expect(adminPage.getByRole("status")).toHaveText("Saved.");

      const published = await postBySlug(createdSlug());
      expect(published).toMatchObject({
        title: renamed,
        body: "Edited text.",
        is_published: true,
        created_by: adminUser.id,
      });
      expect(published?.published_at).not.toBeNull();
      const firstDate = published?.published_at;
      expect(await status(page, `/blog/${createdSlug()}`)).toBe(200);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(renamed);

      // Unpublish and publish again from the list: the first date is kept.
      await adminPage.goto("/admin/blogs");
      await adminPage
        .getByRole("button", { name: `Unpublish ${renamed}` })
        .click();
      await expect(
        adminPage.getByRole("button", {
          name: `Publish ${renamed}`,
          exact: true,
        }),
      ).toBeVisible();
      const unpublished = await postBySlug(createdSlug());
      expect(unpublished?.is_published).toBe(false);
      expect(unpublished?.published_at).toBe(firstDate);
      expect(await status(page, `/blog/${createdSlug()}`)).toBe(404);

      await adminPage
        .getByRole("button", { name: `Publish ${renamed}`, exact: true })
        .click();
      await expect(
        adminPage.getByRole("button", { name: `Unpublish ${renamed}` }),
      ).toBeVisible();
      const again = await postBySlug(createdSlug());
      expect(again?.is_published).toBe(true);
      expect(again?.published_at).toBe(firstDate);
      expect(await status(page, `/blog/${createdSlug()}`)).toBe(200);

      // Saving the form again keeps the first date too.
      await adminPage.goto(`/admin/blogs/${id}`);
      await adminPage.getByLabel("Text", { exact: true }).fill("Edited again.");
      await adminPage.getByRole("button", { name: "Save changes" }).click();
      await expect(adminPage.getByRole("status")).toHaveText("Saved.");
      const resaved = await postBySlug(createdSlug());
      expect(resaved).toMatchObject({
        body: "Edited again.",
        is_published: true,
      });
      expect(resaved?.published_at).toBe(firstDate);
    });

    test("refuses a save made from a form that has gone stale, and keeps the change made elsewhere", async () => {
      const post = await postBySlug(createdSlug());
      expect(post).not.toBeNull();
      const id = post?.id ?? "";

      // The form is open in this tab...
      await adminPage.goto(`/admin/blogs/${id}`);
      // ...and the post is changed from somewhere else (another tab, another admin).
      const elsewhere = await admin
        .from("blog_posts")
        .update({ summary: "Changed elsewhere", is_published: false })
        .eq("id", id);
      if (elsewhere.error)
        throw new Error(`changing the post: ${elsewhere.error.code}`);

      await adminPage
        .getByLabel("Text", { exact: true })
        .fill("Typed in the stale form.");
      await adminPage.getByRole("button", { name: "Save changes" }).click();
      await expect(
        adminPage.getByText("This post was changed elsewhere", {
          exact: false,
        }),
      ).toBeVisible();
      await expect(adminPage.getByRole("status")).toHaveCount(0);
      const kept = await postBySlug(createdSlug());
      expect(kept).toMatchObject({
        summary: "Changed elsewhere",
        is_published: false,
      });
      expect(kept?.body).not.toBe("Typed in the stale form.");

      // After a reload the form is current and the save goes through.
      await adminPage.goto(`/admin/blogs/${id}`);
      await adminPage
        .getByLabel("Text", { exact: true })
        .fill("Typed in the current form.");
      await adminPage.getByRole("button", { name: "Save changes" }).click();
      await expect(adminPage.getByRole("status")).toHaveText("Saved.");
      expect((await postBySlug(createdSlug()))?.body).toBe(
        "Typed in the current form.",
      );

      // A second save from the same page works too: the form took the new time.
      await adminPage
        .getByLabel("Text", { exact: true })
        .fill("Typed a second time.");
      await adminPage.getByRole("button", { name: "Save changes" }).click();
      await expect
        .poll(async () => (await postBySlug(createdSlug()))?.body)
        .toBe("Typed a second time.");
      await expect(
        adminPage.getByText("This post was changed elsewhere", {
          exact: false,
        }),
      ).toHaveCount(0);
    });

    test("creates a post that is published at once, dated and visible", async ({
      page,
    }) => {
      const direct = titled("Direct");
      await adminPage.goto("/admin/blogs/new");
      await adminPage.getByLabel("Title", { exact: true }).fill(direct);
      await adminPage
        .getByLabel("Summary", { exact: true })
        .fill("Direct summary");
      await adminPage.getByLabel("Text", { exact: true }).fill("Direct text.");
      await adminPage
        .getByLabel("Status", { exact: true })
        .selectOption("published");
      await adminPage.getByRole("button", { name: "Create post" }).click();
      await adminPage.waitForURL(/\/admin\/blogs$/);

      const row = await postBySlug(slugOf("Direct"));
      expect(row).toMatchObject({
        is_published: true,
        created_by: adminUser.id,
      });
      expect(row?.published_at).not.toBeNull();
      expect(await status(page, `/blog/${slugOf("Direct")}`)).toBe(200);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(direct);
    });

    test("deletes it only after a confirm, and visitors lose it", async ({
      page,
    }) => {
      const title = `${created} Renamed`;
      await adminPage.goto("/admin/blogs");

      // Dismissing the confirm keeps the post.
      adminPage.once("dialog", (dialog) => void dialog.dismiss());
      await adminPage.getByRole("button", { name: `Delete ${title}` }).click();
      await expect(
        adminPage.getByRole("link", { name: title, exact: true }),
      ).toBeVisible();
      expect(await postBySlug(createdSlug())).not.toBeNull();

      adminPage.once("dialog", (dialog) => void dialog.accept());
      await adminPage.getByRole("button", { name: `Delete ${title}` }).click();
      await expect(
        adminPage.getByRole("link", { name: title, exact: true }),
      ).toHaveCount(0);
      expect(await postBySlug(createdSlug())).toBeNull();
      expect(await status(page, `/blog/${createdSlug()}`)).toBe(404);
    });
  });
});
