import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BlogBody } from "@/components/blog/blog-body";
import { getPublishedPost } from "@/lib/blog/data";
import { formatDateIst } from "@/lib/format";

// A draft, an unknown slug and a string that cannot be a slug are all a 404 (DEC-78).
export async function generateMetadata(
  props: PageProps<"/blog/[slug]">,
): Promise<Metadata> {
  const post = await getPublishedPost((await props.params).slug);
  if (!post) return { title: "Post not found" };
  return { title: post.title, description: post.summary };
}

export default async function BlogPostPage(props: PageProps<"/blog/[slug]">) {
  const post = await getPublishedPost((await props.params).slug);
  if (!post) notFound();

  return (
    <article className="mx-auto max-w-3xl px-4 py-12 sm:py-16">
      <Link
        href="/blog"
        className="text-muted-foreground text-sm underline-offset-4 hover:underline"
      >
        All posts
      </Link>
      <h1 className="mt-4 text-3xl leading-tight font-semibold tracking-tight break-words">
        {post.title}
      </h1>
      {post.publishedAt ? (
        <p className="text-muted-foreground mt-3 text-sm">
          <time dateTime={post.publishedAt}>
            {formatDateIst(post.publishedAt)}
          </time>
        </p>
      ) : null}
      <BlogBody body={post.body} />
    </article>
  );
}
