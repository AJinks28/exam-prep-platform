import type { Metadata } from "next";
import Link from "next/link";
import { RowAction } from "@/components/admin/row-action";
import { Button } from "@/components/ui/button";
import { requireAdmin } from "@/lib/auth/require-user";
import { formatDateIst } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { deleteBlogPost, setBlogPublished } from "./actions";

export const metadata: Metadata = { title: "Blogs" };

// Blog posts are few (the client's first twelve), so the list is capped and a note says
// so when it is (DEC-78).
const LIST_LIMIT = 100;

export default async function BlogsPage() {
  await requireAdmin();
  const supabase = await createClient();

  const { data, count, error } = await supabase
    .from("blog_posts")
    .select("id, title, slug, is_published, published_at, updated_at", {
      count: "exact",
    })
    .order("updated_at", { ascending: false })
    .order("id")
    .limit(LIST_LIMIT);
  if (error) throw new Error(`blog posts lookup failed: ${error.code}`);
  const posts = data ?? [];

  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Blogs</h1>
        <Button asChild className="max-md:h-11">
          <Link href="/admin/blogs/new">New post</Link>
        </Button>
      </div>

      <p className="text-muted-foreground text-sm" role="status">
        {count ?? 0} post{count === 1 ? "" : "s"}
        {(count ?? 0) > LIST_LIMIT
          ? `, showing the ${LIST_LIMIT} most recently changed`
          : ""}
      </p>

      {posts.length === 0 ? (
        <p className="text-sm">No posts yet.</p>
      ) : (
        <ul className="space-y-3">
          {posts.map((post) => (
            <li
              key={post.id}
              className="flex flex-wrap items-start justify-between gap-3 rounded-lg border p-3"
            >
              <div className="min-w-0 space-y-1">
                <Link
                  href={`/admin/blogs/${post.id}`}
                  className="font-medium break-words underline-offset-4 hover:underline"
                >
                  {post.title}
                </Link>
                <p className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                  <span
                    className={
                      post.is_published
                        ? "rounded bg-green-100 px-1.5 py-0.5 text-xs text-green-900 dark:bg-green-950 dark:text-green-200"
                        : "bg-muted rounded px-1.5 py-0.5 text-xs"
                    }
                  >
                    {post.is_published ? "Published" : "Draft"}
                  </span>
                  {post.is_published && post.published_at ? (
                    <span>Published {formatDateIst(post.published_at)}</span>
                  ) : null}
                  <span>Changed {formatDateIst(post.updated_at)}</span>
                  {post.is_published ? (
                    <Link
                      href={`/blog/${post.slug}`}
                      className="underline-offset-4 hover:underline"
                    >
                      View on the site
                    </Link>
                  ) : null}
                </p>
              </div>
              <div className="flex flex-wrap items-start gap-2">
                <RowAction
                  action={setBlogPublished}
                  fields={{
                    id: post.id,
                    publish: post.is_published ? "false" : "true",
                  }}
                  label={post.is_published ? "Unpublish" : "Publish"}
                  ariaLabel={`${post.is_published ? "Unpublish" : "Publish"} ${post.title}`}
                />
                <RowAction
                  action={deleteBlogPost}
                  fields={{ id: post.id }}
                  label="Delete"
                  ariaLabel={`Delete ${post.title}`}
                  variant="destructive"
                  confirm={`Delete "${post.title}"? This cannot be undone.`}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
