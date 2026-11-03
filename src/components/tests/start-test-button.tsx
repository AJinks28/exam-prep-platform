"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { startTest } from "@/app/(student)/tests/actions";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { CONNECTION_ERROR, isRedirectError } from "@/lib/client-errors";

// Starts the test and goes to the attempt (the action redirects); only an error
// stays on this page. A request that never answers is shown as a message instead of
// replacing the page with the error page.
export function StartTestButton({ testId }: { testId: string }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  // A test was started in another tab: the way to it is the resume banner on /tests.
  const [inProgress, setInProgress] = useState(false);

  return (
    <div className="space-y-3">
      <Button
        disabled={pending}
        onClick={() => {
          setError(null);
          setInProgress(false);
          startTransition(async () => {
            try {
              const result = await startTest(testId);
              if (!result.ok) {
                setError(result.error);
                setInProgress(result.code === "in_progress");
              }
            } catch (e) {
              if (isRedirectError(e)) throw e;
              setError(CONNECTION_ERROR);
            }
          });
        }}
        className="max-md:h-11"
      >
        {pending ? "Starting..." : "Start the test"}
      </Button>
      {error ? (
        <Alert variant="destructive">
          <AlertDescription>
            {error}
            {inProgress ? (
              <>
                {" "}
                <Link href="/tests" className="underline">
                  Go to your test
                </Link>
                .
              </>
            ) : null}
          </AlertDescription>
        </Alert>
      ) : null}
    </div>
  );
}
