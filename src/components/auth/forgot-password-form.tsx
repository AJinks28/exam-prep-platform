"use client";

import Link from "next/link";
import { useActionState } from "react";
import { FormField } from "@/components/auth/form-field";
import { useSavedFields } from "@/components/auth/use-saved-fields";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { forgotPassword } from "@/lib/auth/actions";

export function ForgotPasswordForm() {
  const [state, action, pending] = useActionState(forgotPassword, undefined);
  const { saved, onSubmit } = useSavedFields(["email"]);
  const errors = state && !state.ok ? state.fieldErrors : undefined;

  if (state?.ok) {
    return (
      <Alert>
        <AlertTitle>Check your email</AlertTitle>
        <AlertDescription>
          If an account exists for that address, we have sent a link to reset
          the password.
        </AlertDescription>
      </Alert>
    );
  }

  return (
    <form action={action} onSubmit={onSubmit} className="space-y-4" noValidate>
      <FormField
        name="email"
        label="Email"
        type="email"
        inputMode="email"
        autoComplete="email"
        defaultValue={saved.email}
        errors={errors?.email}
      />
      {state && !state.ok ? (
        <Alert variant="destructive">
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      ) : null}
      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? "Sending..." : "Send reset link"}
      </Button>
      <p className="text-center text-sm">
        <Link href="/login" className="underline">
          Back to log in
        </Link>
      </p>
    </form>
  );
}
