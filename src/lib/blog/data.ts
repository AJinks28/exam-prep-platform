import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { blogSlugPattern } from "@/lib/validation/blog";

// Public blog data (DEC-78). Every query asks for published posts explicitly: an admin
// can read drafts too (their policy), and the public pages must not show them the
// difference. Columns are listed by name because a visitor's grant covers a column list,
// so `select *` would be refused.

// The list shows this many, newest first. There is no paging yet (a note in the QA record).
const LIST_LIMIT = 100;

const CARD_COLUMNS = "id, title, slug, summary, published_at";

export type BlogCard = {
  id: string;
  title: string;
  slug: string;
  summary: string;
  publishedAt: string | null;
};

function toCard(row: {
  id: string;
  title: string;
  slug: string;
  summary: string;
  published_at: string | null;
}): BlogCard {
  return {
    id: row.id,
    title: row.title,
    slug: row.slug,
    summary: row.summary,
    publishedAt: row.published_at,
  };
}

// The homepage section. A failed query hides the section instead of breaking the page.
export async function getLatestPosts(limit: number) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("blog_posts")
    .select(CARD_COLUMNS)
    .eq("is_published", true)
    .order("published_at", { ascending: false })
    .order("id")
    .limit(limit);
  if (error) console.error("[home:blog]", error.code ?? "unknown");
  return { posts: (data ?? []).map(toCard), failed: Boolean(error) };
}

// The homepage's "Plan your preparation" cards: which of these slugs are published. A
// failed query hides the section instead of breaking the page.
export async function getPublishedSlugs(slugs: readonly string[]) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("blog_posts")
    .select("slug")
    .eq("is_published", true)
    .in("slug", [...slugs]);
  if (error) console.error("[home:guides]", error.code ?? "unknown");
  return new Set((data ?? []).map((row) => row.slug));
}

// /blog: a failure is an error page, not an empty list that looks like "no posts".
export async function getPublishedPosts() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("blog_posts")
    .select(CARD_COLUMNS)
    .eq("is_published", true)
    .order("published_at", { ascending: false })
    .order("id")
    .limit(LIST_LIMIT);
  if (error) throw new Error(`blog list failed: ${error.code}`);
  return data.map(toCard);
}

// /blog/[slug]: null for an unknown slug, a draft, or a string that cannot be a slug (the
// pattern is checked before the query).
export const getPublishedPost = cache(async (slug: string) => {
  if (!blogSlugPattern.test(slug) || slug.length > 100) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("blog_posts")
    .select("id, title, slug, summary, body, published_at")
    .eq("slug", slug)
    .eq("is_published", true)
    .maybeSingle();
  if (error) throw new Error(`blog post failed: ${error.code}`);
  if (!data) return null;
  return {
    ...toCard(data),
    body: data.body,
  };
});
