"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  done,
  fail,
  GENERIC_ERROR,
  INVALID_FIELDS,
  invalid,
  type Result,
} from "@/lib/admin/results";
import { requireAdmin } from "@/lib/auth/require-user";
import { createClient } from "@/lib/supabase/server";
import { readFields } from "@/lib/validation/auth";
import {
  blogFieldNames,
  blogPostSchema,
  blogSlug,
  publishedAtFor,
} from "@/lib/validation/blog";
import { idSchema } from "@/lib/validation/catalog";

// Every action here starts with requireAdmin() (a layout alone is not enough) and then
// uses the user client, so the admin-only RLS policies and column grants are a second layer
// (DEC-78). Nothing here needs to bypass RLS.

type Client = Awaited<ReturnType<typeof createClient>>;

// The form carries the `updated_at` it was opened with. An edit applies only if the post still
// has it, so a form left open in another tab cannot silently undo what was changed since (a
// post unpublished from the list, an edit by another admin). PostgREST returns the time with
// an offset and microseconds, which this accepts and the database compares exactly.
const openedAtSchema = z.iso.datetime({ offset: true });
const CHANGED_ELSEWHERE =
  "This post was changed elsewhere after you opened it. Reload the page to see the latest version, then make your change again.";

// The first publication date of a post, null when it was never published. Read before a save
// so a post that is published again keeps the date it first went live.
async function firstPublishedAt(supabase: Client, id: string) {
  const { data, error } = await supabase
    .from("blog_posts")
    .select("published_at")
    .eq("id", id)
    .maybeSingle();
  return {
    error,
    found: data !== null,
    publishedAt: data?.published_at ?? null,
  };
}

export async function createBlogPost(
  _prev: Result | undefined,
  formData: FormData,
): Promise<Result> {
  const admin = await requireAdmin();
  const parsed = blogPostSchema.safeParse(readFields(formData, blogFieldNames));
  if (!parsed.success) return invalid(parsed.error);
  const post = parsed.data;

  const supabase = await createClient();
  const { error } = await supabase.from("blog_posts").insert({
    title: post.title,
    // Made from the title now and never changed, so a rename cannot break a link.
    slug: blogSlug(post.title),
    summary: post.summary,
    body: post.body,
    is_published: post.isPublished,
    published_at: publishedAtFor(post.isPublished, null, new Date()),
    created_by: admin.id,
  });
  if (error) {
    // 23505: the slug is taken, so a post with this title or a very similar one exists.
    if (error.code === "23505") {
      return {
        ok: false,
        error: INVALID_FIELDS,
        fieldErrors: {
          title: [
            "A post with this title or a very similar one already exists.",
          ],
        },
      };
    }
    return fail("blog-create", error);
  }

  redirect("/admin/blogs");
}

export async function updateBlogPost(
  _prev: Result | undefined,
  formData: FormData,
): Promise<Result> {
  // Authorise before touching anything, including the id check.
  await requireAdmin();
  const id = idSchema.safeParse(formData.get("id"));
  if (!id.success) return { ok: false, error: GENERIC_ERROR };
  const openedAt = openedAtSchema.safeParse(formData.get("updatedAt"));
  if (!openedAt.success) return { ok: false, error: GENERIC_ERROR };
  const parsed = blogPostSchema.safeParse(readFields(formData, blogFieldNames));
  if (!parsed.success) return invalid(parsed.error);
  const post = parsed.data;

  const supabase = await createClient();
  const existing = await firstPublishedAt(supabase, id.data);
  if (existing.error) return fail("blog-read", existing.error);
  if (!existing.found) return { ok: false, error: "Post not found." };

  // The slug is not in the update: its column grant is closed on purpose.
  const { data, error } = await supabase
    .from("blog_posts")
    .update({
      title: post.title,
      summary: post.summary,
      body: post.body,
      is_published: post.isPublished,
      published_at: publishedAtFor(
        post.isPublished,
        existing.publishedAt,
        new Date(),
      ),
    })
    .eq("id", id.data)
    .eq("updated_at", openedAt.data)
    .select("id");
  if (error) return fail("blog-update", error);
  // The post was there a moment ago (read above), so no row means it changed since the form
  // was opened (or was deleted in between).
  if (data.length === 0) return { ok: false, error: CHANGED_ELSEWHERE };

  refresh();
  return done;
}

// Publish or unpublish from the list.
export async function setBlogPublished(
  _prev: Result | undefined,
  formData: FormData,
): Promise<Result> {
  await requireAdmin();
  const fields = z
    .object({
      id: idSchema,
      publish: z.enum(["true", "false"]).transform((value) => value === "true"),
    })
    .safeParse(readFields(formData, ["id", "publish"]));
  if (!fields.success) return { ok: false, error: GENERIC_ERROR };

  const supabase = await createClient();
  const existing = await firstPublishedAt(supabase, fields.data.id);
  if (existing.error) return fail("blog-read", existing.error);
  if (!existing.found) return { ok: false, error: "Post not found." };

  const { data, error } = await supabase
    .from("blog_posts")
    .update({
      is_published: fields.data.publish,
      published_at: publishedAtFor(
        fields.data.publish,
        existing.publishedAt,
        new Date(),
      ),
    })
    .eq("id", fields.data.id)
    .select("id");
  if (error) return fail("blog-publish", error);
  if (data.length === 0) return { ok: false, error: "Post not found." };

  refresh();
  return done;
}

export async function deleteBlogPost(
  _prev: Result | undefined,
  formData: FormData,
): Promise<Result> {
  await requireAdmin();
  const id = idSchema.safeParse(formData.get("id"));
  if (!id.success) return { ok: false, error: GENERIC_ERROR };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("blog_posts")
    .delete()
    .eq("id", id.data)
    .select("id");
  if (error) return fail("blog-delete", error);
  if (data.length === 0) return { ok: false, error: "Post not found." };

  refresh();
  return done;
}
