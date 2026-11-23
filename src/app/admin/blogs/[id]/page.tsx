import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BlogForm, type BlogFormValues } from "@/components/admin/blog-form";
import { BlogBody } from "@/components/blog/blog-body";
import { requireAdmin } from "@/lib/auth/require-user";
import { createClient } from "@/lib/supabase/server";
import { idSchema } from "@/lib/validation/catalog";
import { updateBlogPost } from "../actions";

export const metadata: Metadata = { title: "Edit post" };

export default async function EditBlogPostPage(
  props: PageProps<"/admin/blogs/[id]">,
) {
  await requireAdmin();
  const parsedId = idSchema.safeParse((await props.params).id);
  if (!parsedId.success) notFound();

  const supabase = await createClient();
  const { data: post, error } = await supabase
    .from("blog_posts")
    .select("id, title, summary, body, is_published, updated_at")
    .eq("id", parsedId.data)
    .maybeSingle();
  if (error) throw new Error(`blog post lookup failed: ${error.code}`);
  if (!post) notFound();

  const initial: BlogFormValues = {
    title: post.title,
    summary: post.summary,
    body: post.body,
    status: post.is_published ? "published" : "draft",
  };

  return (
    <div className="space-y-8">
      <div className="space-y-1">
        <Link
          href="/admin/blogs"
          className="text-muted-foreground text-sm underline-offset-4 hover:underline"
        >
          All posts
        </Link>
        <h1 className="text-2xl font-semibold">Edit post</h1>
      </div>

      <BlogForm
        action={updateBlogPost}
        initial={initial}
        submitLabel="Save changes"
        hidden={{ id: post.id, updatedAt: post.updated_at }}
      />

      <section aria-labelledby="preview-title" className="max-w-3xl">
        <h2 id="preview-title" className="text-lg font-semibold">
          Preview of the saved post
        </h2>
        <p className="text-muted-foreground text-sm">
          How the text reads on the site, as last saved (a draft is not visible
          to visitors).
        </p>
        <div className="mt-3 rounded-lg border p-4">
          <p className="text-xl font-semibold break-words">{post.title}</p>
          <BlogBody body={post.body} />
        </div>
      </section>
    </div>
  );
}
