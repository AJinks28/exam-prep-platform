import type { Metadata } from "next";
import Link from "next/link";
import { BlogForm, type BlogFormValues } from "@/components/admin/blog-form";
import { requireAdmin } from "@/lib/auth/require-user";
import { createBlogPost } from "../actions";

export const metadata: Metadata = { title: "New post" };

const blank: BlogFormValues = {
  title: "",
  summary: "",
  body: "",
  status: "draft",
};

export default async function NewBlogPostPage() {
  await requireAdmin();

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <Link
          href="/admin/blogs"
          className="text-muted-foreground text-sm underline-offset-4 hover:underline"
        >
          All posts
        </Link>
        <h1 className="text-2xl font-semibold">New post</h1>
      </div>

      <BlogForm
        action={createBlogPost}
        initial={blank}
        submitLabel="Create post"
      />
    </div>
  );
}
