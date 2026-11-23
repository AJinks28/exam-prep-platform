import { describe, expect, it } from "vitest";
import {
  BLOG_LIMITS,
  blogPostSchema,
  blogSlug,
  blogSlugPattern,
  publishedAtFor,
} from "@/lib/validation/blog";

const valid = {
  title: "  A Good Title  ",
  summary: "A short summary.",
  body: "## Heading\r\n\r\nText.",
  status: "draft",
};

// The message a form shows for a field is the first one (invalid() flattens the errors in order).
function fieldErrors(input: Record<string, unknown>) {
  const result = blogPostSchema.safeParse(input);
  if (result.success) return {};
  const first: Record<string, string> = {};
  for (const issue of result.error.issues) {
    first[String(issue.path[0])] ??= issue.message;
  }
  return first;
}

describe("blogPostSchema", () => {
  it("trims, turns CRLF into LF and reads the status", () => {
    expect(blogPostSchema.parse(valid)).toEqual({
      title: "A Good Title",
      summary: "A short summary.",
      body: "## Heading\n\nText.",
      isPublished: false,
    });
    expect(
      blogPostSchema.parse({ ...valid, status: "published" }),
    ).toMatchObject({ isPublished: true });
  });

  it("turns line breaks and runs of spaces in the summary into single spaces", () => {
    expect(
      blogPostSchema.parse({ ...valid, summary: " one\r\n two\n\n  three " })
        .summary,
    ).toBe("one two three");
  });

  it("refuses an empty or blank title, summary and body, each with its own message", () => {
    for (const blank of ["", "   ", "\n\t "]) {
      expect(
        fieldErrors({ ...valid, title: blank, summary: blank, body: blank }),
      ).toEqual({
        title: "Enter a title.",
        summary: "Enter a short summary.",
        body: "Enter the text of the post.",
      });
    }
  });

  it("allows the limit and refuses one more, for each text", () => {
    const at = (n: number) => "a".repeat(n);
    expect(
      blogPostSchema.safeParse({
        ...valid,
        title: at(BLOG_LIMITS.title),
        summary: at(BLOG_LIMITS.summary),
        body: at(BLOG_LIMITS.body),
      }).success,
    ).toBe(true);
    expect(fieldErrors({ ...valid, title: at(BLOG_LIMITS.title + 1) })).toEqual(
      { title: "Use at most 150 characters." },
    );
    expect(
      fieldErrors({ ...valid, summary: at(BLOG_LIMITS.summary + 1) }),
    ).toEqual({ summary: "Use at most 300 characters." });
    expect(fieldErrors({ ...valid, body: at(BLOG_LIMITS.body + 1) })).toEqual({
      body: "Use at most 60,000 characters.",
    });
  });

  it("measures the limit after trimming, and the summary after collapsing spaces", () => {
    expect(
      blogPostSchema.safeParse({
        ...valid,
        title: ` ${"a".repeat(BLOG_LIMITS.title)} `,
        summary: `${"a ".repeat(100)}   `,
      }).success,
    ).toBe(true);
  });

  it("refuses a title that cannot make a slug", () => {
    expect(fieldErrors({ ...valid, title: "!!!" })).toEqual({
      title: "Use at least one letter or number (A to Z, 0 to 9).",
    });
    expect(fieldErrors({ ...valid, title: "गणित" }).title).toMatch(/letter/);
  });

  it("refuses a status that is not draft or published", () => {
    for (const status of ["", "Published", "live", undefined]) {
      expect(fieldErrors({ ...valid, status })).toHaveProperty("status");
    }
  });

  it("refuses a field that is missing", () => {
    expect(Object.keys(fieldErrors({}))).toEqual(
      expect.arrayContaining(["title", "summary", "body", "status"]),
    );
  });
});

describe("blogSlug", () => {
  it("makes a slug that matches the stored pattern", () => {
    const slug = blogSlug(
      "Complete GPAT Preparation Guide: Strategy, Syllabus, Books and Timeline",
    );
    expect(slug).toBe(
      "complete-gpat-preparation-guide-strategy-syllabus-books-and-timeline",
    );
    expect(blogSlugPattern.test(slug)).toBe(true);
  });

  it("keeps up to 100 characters and never ends with a dash", () => {
    const slug = blogSlug(`${"word ".repeat(40)}end`);
    expect(slug.length).toBeLessThanOrEqual(BLOG_LIMITS.slug);
    expect(slug.length).toBeGreaterThan(60);
    expect(slug.endsWith("-")).toBe(false);
  });
});

describe("blogSlugPattern", () => {
  it.each(["a", "gpat-2026", "a-b-c", "3-month-plan"])("accepts %j", (slug) => {
    expect(blogSlugPattern.test(slug)).toBe(true);
  });

  it.each(["", "-a", "a-", "a--b", "A", "a b", "a/b", "a_b", "../x", "é"])(
    "refuses %j",
    (slug) => {
      expect(blogSlugPattern.test(slug)).toBe(false);
    },
  );
});

describe("publishedAtFor", () => {
  const now = new Date("2026-11-22T10:00:00.000Z");
  const first = "2026-10-01T05:00:00.000Z";

  it("dates a post that is published for the first time", () => {
    expect(publishedAtFor(true, null, now)).toBe("2026-11-22T10:00:00.000Z");
  });

  it("keeps the first date when a published post is saved again or republished", () => {
    expect(publishedAtFor(true, first, now)).toBe(first);
  });

  it("keeps the date when a post is unpublished, and has none for a draft that never was live", () => {
    expect(publishedAtFor(false, first, now)).toBe(first);
    expect(publishedAtFor(false, null, now)).toBeNull();
  });
});
