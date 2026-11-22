import { z } from "zod";
import { slugify } from "@/lib/admin/catalog";

// The limits are the database's check constraints (migration 23, DEC-78). JavaScript counts
// UTF-16 units and Postgres counts characters, so a text with emoji is refused a little
// early here, never accepted here and refused there.
export const BLOG_LIMITS = {
  title: 150,
  slug: 100,
  summary: 300,
  body: 60_000,
} as const;

export const blogFieldNames = ["title", "summary", "body", "status"] as const;

// A slug is made from the title when the post is created and never changes (DEC-78).
export const blogSlugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function blogSlug(title: string): string {
  return slugify(title, BLOG_LIMITS.slug);
}

export const blogPostSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, "Enter a title.")
      .max(BLOG_LIMITS.title, `Use at most ${BLOG_LIMITS.title} characters.`)
      .refine((value) => blogSlug(value) !== "", {
        message: "Use at least one letter or number (A to Z, 0 to 9).",
      }),
    // One paragraph on the cards: a pasted line break becomes a space.
    summary: z
      .string()
      .transform((value) => value.replace(/\s+/g, " ").trim())
      .pipe(
        z
          .string()
          .min(1, "Enter a short summary.")
          .max(
            BLOG_LIMITS.summary,
            `Use at most ${BLOG_LIMITS.summary} characters.`,
          ),
      ),
    // A textarea posts CRLF; the stored text uses LF.
    body: z
      .string()
      .transform((value) => value.replace(/\r\n?/g, "\n").trim())
      .pipe(
        z
          .string()
          .min(1, "Enter the text of the post.")
          .max(
            BLOG_LIMITS.body,
            `Use at most ${BLOG_LIMITS.body.toLocaleString("en-IN")} characters.`,
          ),
      ),
    status: z.enum(["draft", "published"]),
  })
  .transform((post) => ({
    title: post.title,
    summary: post.summary,
    body: post.body,
    isPublished: post.status === "published",
  }));

// The date a post went live (DEC-78). The first date is kept when a post is unpublished
// and published again, and a post that was never published has none; the database also
// refuses a published post without one.
export function publishedAtFor(
  isPublished: boolean,
  existing: string | null,
  now: Date,
): string | null {
  if (!isPublished) return existing;
  return existing ?? now.toISOString();
}
