import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import type { BlogCard } from "@/lib/blog/data";
import { formatDateIst } from "@/lib/format";

// One post in a list (the homepage and /blog): the title is the link. `headingLevel` keeps
// the page's heading order (h2 under the page title, h3 under a homepage section).
export function PostCard({
  post,
  headingLevel,
}: {
  post: BlogCard;
  headingLevel: 2 | 3;
}) {
  const Heading = headingLevel === 2 ? "h2" : "h3";
  return (
    <Card className="h-full min-w-0">
      <CardContent className="space-y-2">
        <Heading className="text-lg leading-snug font-semibold break-words">
          <Link
            href={`/blog/${post.slug}`}
            className="underline-offset-4 hover:underline"
          >
            {post.title}
          </Link>
        </Heading>
        {post.publishedAt ? (
          <p className="text-muted-foreground text-xs">
            <time dateTime={post.publishedAt}>
              {formatDateIst(post.publishedAt)}
            </time>
          </p>
        ) : null}
        <p className="text-muted-foreground text-sm break-words">
          {post.summary}
        </p>
      </CardContent>
    </Card>
  );
}
