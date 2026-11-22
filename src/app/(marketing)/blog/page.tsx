import type { Metadata } from "next";
import { PostCard } from "@/components/blog/post-card";
import { blogPage } from "@/content/home";
import { getPublishedPosts } from "@/lib/blog/data";

export const metadata: Metadata = {
  title: blogPage.title,
  description: blogPage.description,
};

export default async function BlogPage() {
  const posts = await getPublishedPosts();

  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:py-16">
      <h1 className="text-3xl font-semibold tracking-tight">
        {blogPage.title}
      </h1>
      <p className="text-muted-foreground mt-3">{blogPage.description}</p>
      {posts.length === 0 ? (
        <p className="mt-8">{blogPage.empty}</p>
      ) : (
        <ul className="mt-8 space-y-4">
          {posts.map((post) => (
            <li key={post.id}>
              <PostCard post={post} headingLevel={2} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
