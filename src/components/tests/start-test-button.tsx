"use client";

import { useState, useTransition } from "react";
import { startTest } from "@/app/(student)/tests/actions";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { CONNECTION_ERROR, isRedirectError } from "@/lib/client-errors";

// Starts the test and goes to the attempt (the action redirects); only an error
// stays on this page. A request that never answers is shown as a message instead of
// replacing the page with the error page.
export function StartTestButton({
  testId,
  disabled,
}: {
  testId: string;
  disabled?: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="space-y-3">
      <Button
        disabled={disabled || pending}
        onClick={() => {
          setError(null);
          startTransition(async () => {
            try {
              const result = await startTest(testId);
              if (!result.ok) setError(result.error);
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
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
    </div>
  );
}
