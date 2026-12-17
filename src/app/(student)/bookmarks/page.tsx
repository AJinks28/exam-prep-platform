import type { Metadata } from "next";
import Link from "next/link";
import { RemoveBookmarkButton } from "@/components/practice/bookmark-button";
import { Button } from "@/components/ui/button";
import { requireUser } from "@/lib/auth/require-user";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Bookmarks" };

const SHOWN = 100;

export default async function BookmarksPage() {
  const user = await requireUser();
  const supabase = await createClient();

  // The plan and the count do not depend on each other: read together (R2-01 C).
  // The count is of the student's own rows only, whether or not they can read the
  // questions behind them. RLS lets an admin read everyone's, so the user is named.
  const [subscribedResult, countResult] = await Promise.all([
    supabase.rpc("current_user_has_active_subscription"),
    supabase
      .from("bookmarks")
      .select("question_id", { count: "exact", head: true })
      .eq("user_id", user.id),
  ]);
  const { data: subscribed, error: subscribedError } = subscribedResult;
  if (subscribedError) {
    throw new Error(`subscription lookup failed: ${subscribedError.code}`);
  }

  const { count, error: countError } = countResult;
  if (countError) throw new Error(`bookmarks count failed: ${countError.code}`);
  const total = count ?? 0;

  // A student can read question text only with an active plan. After it ends the
  // bookmarks are kept; the page says so and shows them again after renewal.
  if (!subscribed) {
    return (
      <div className="max-w-xl space-y-4">
        <h1 className="text-2xl font-semibold">Bookmarks</h1>
        <div className="space-y-3 rounded-lg border p-4">
          <p className="font-medium">
            Your plan has ended, so your bookmarks are hidden for now.
          </p>
          <p className="text-muted-foreground text-sm">
            {total === 0
              ? "You have not saved any questions."
              : `Your ${total} saved question${total === 1 ? " is" : "s are"} kept and will show here again after you renew.`}
          </p>
          <Button asChild className="max-md:h-11">
            <Link href="/subscribe">See the plans</Link>
          </Button>
        </div>
      </div>
    );
  }

  // A question that is no longer published (or whose subject or chapter was
  // switched off) comes back as null: the bookmark stays and can be removed.
  const { data, error } = await supabase
    .from("bookmarks")
    .select(
      "question_id, created_at, questions(id, stem, difficulty, subjects(name), chapters(name))",
    )
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(SHOWN);
  if (error) throw new Error(`bookmarks lookup failed: ${error.code}`);

  return (
    <div className="max-w-2xl space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">Bookmarks</h1>
        <p className="text-muted-foreground text-sm">
          Questions you saved while practicing.
        </p>
      </div>

      {data.length === 0 ? (
        <p className="text-sm">
          No bookmarks yet. Use the Bookmark button on a question while you
          practice.{" "}
          <Link href="/practice" className="underline">
            Start practicing
          </Link>
        </p>
      ) : (
        <ul className="space-y-3">
          {data.map((bookmark) => {
            const question = bookmark.questions;
            return (
              <li
                key={bookmark.question_id}
                className="space-y-3 rounded-lg border p-3"
              >
                {question ? (
                  <div className="space-y-1">
                    <p className="text-muted-foreground flex flex-wrap gap-x-3 text-xs">
                      <span>
                        {question.subjects?.name} / {question.chapters?.name}
                      </span>
                      {question.difficulty ? (
                        <span className="capitalize">
                          {question.difficulty}
                        </span>
                      ) : null}
                    </p>
                    <p className="break-words whitespace-pre-line">
                      {question.stem}
                    </p>
                  </div>
                ) : (
                  <p className="text-muted-foreground text-sm">
                    This question is not available any more.
                  </p>
                )}
                <RemoveBookmarkButton questionId={bookmark.question_id} />
              </li>
            );
          })}
        </ul>
      )}

      {total > SHOWN ? (
        <p className="text-muted-foreground text-sm">
          Showing your latest {SHOWN} of {total} bookmarks.
        </p>
      ) : null}
    </div>
  );
}
