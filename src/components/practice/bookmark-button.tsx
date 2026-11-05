"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Bookmark } from "lucide-react";
import { setBookmark } from "@/app/(student)/bookmarks/actions";
import { Button } from "@/components/ui/button";
import { CONNECTION_ERROR, isRedirectError } from "@/lib/client-errors";

type ToggleProps = {
  questionId: string;
  initialSaved: boolean;
  // Lets a parent that owns a list of bookmarked ids keep it in step.
  onChange?: (saved: boolean) => void;
  // In a long list, tells a screen reader which question the button is for.
  questionNumber?: number;
};

// A toggle on a question (practice and the summary). Saves straight away; the
// pressed state follows the server's answer, never a guess.
export function BookmarkButton({
  questionId,
  initialSaved,
  onChange,
  questionNumber,
}: ToggleProps) {
  const [saved, setSaved] = useState(initialSaved);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function toggle() {
    setError(null);
    startTransition(async () => {
      try {
        const result = await setBookmark({ questionId, saved: !saved });
        if (result.ok) {
          setSaved(result.data.saved);
          onChange?.(result.data.saved);
        } else {
          setError(result.error);
        }
      } catch (e) {
        if (isRedirectError(e)) throw e;
        setError(CONNECTION_ERROR);
      }
    });
  }

  return (
    <div className="space-y-1">
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={toggle}
        disabled={pending}
        aria-pressed={saved}
        aria-label={
          questionNumber === undefined
            ? undefined
            : `${saved ? "Bookmarked" : "Bookmark"} question ${questionNumber}`
        }
        className="max-md:h-11"
      >
        <Bookmark aria-hidden="true" className={saved ? "fill-current" : ""} />
        {saved ? "Bookmarked" : "Bookmark"}
      </Button>
      {error ? (
        <p className="text-destructive text-sm" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

// The button in the /bookmarks list: removes the bookmark and refreshes the list.
export function RemoveBookmarkButton({ questionId }: { questionId: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <div className="space-y-1">
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={pending}
        onClick={() => {
          setError(null);
          startTransition(async () => {
            try {
              const result = await setBookmark({ questionId, saved: false });
              if (result.ok) router.refresh();
              else setError(result.error);
            } catch (e) {
              if (isRedirectError(e)) throw e;
              setError(CONNECTION_ERROR);
            }
          });
        }}
        className="max-md:h-11"
      >
        {pending ? "Removing..." : "Remove bookmark"}
      </Button>
      {error ? (
        <p className="text-destructive text-sm" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
