"use client";

import { useActionState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { resendVerification } from "@/lib/auth/actions";

// Shown under the login form when the email is not verified yet. A separate form on
// purpose: forms cannot be nested.
export function ResendVerification({ email }: { email: string }) {
  const [state, action, pending] = useActionState(
    resendVerification,
    undefined,
  );

  if (state?.ok) {
    return (
      <Alert>
        <AlertDescription>
          If that address has a sign-up waiting for verification, we have sent a
          new link.
        </AlertDescription>
      </Alert>
    );
  }

  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="email" value={email} />
      <Button
        type="submit"
        variant="outline"
        className="w-full"
        disabled={pending}
      >
        {pending ? "Sending..." : "Resend verification email"}
      </Button>
      {state && !state.ok ? (
        <p className="text-destructive text-sm">{state.error}</p>
      ) : null}
    </form>
  );
}
