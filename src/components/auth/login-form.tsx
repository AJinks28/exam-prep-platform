"use client";

import Link from "next/link";
import { useActionState } from "react";
import { FormField } from "@/components/auth/form-field";
import { useSavedFields } from "@/components/auth/use-saved-fields";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ResendVerification } from "@/components/auth/resend-verification";
import { Button } from "@/components/ui/button";
import { login } from "@/lib/auth/actions";

export function LoginForm({ next }: { next?: string }) {
  const [state, action, pending] = useActionState(login, undefined);
  const { saved, onSubmit } = useSavedFields(["email"]);
  const errors = state && !state.ok ? state.fieldErrors : undefined;

  return (
    <div className="space-y-4">
      <form
        action={action}
        onSubmit={onSubmit}
        className="space-y-4"
        noValidate
      >
        <input type="hidden" name="next" value={next ?? ""} />
        <FormField
          name="email"
          label="Email"
          type="email"
          inputMode="email"
          autoComplete="email"
          defaultValue={saved.email}
          errors={errors?.email}
        />
        <FormField
          name="password"
          label="Password"
          type="password"
          autoComplete="current-password"
          errors={errors?.password}
        />
        {state && !state.ok ? (
          <Alert variant="destructive">
            <AlertDescription>{state.error}</AlertDescription>
          </Alert>
        ) : null}
        <Button type="submit" className="w-full" disabled={pending}>
          {pending ? "Logging in..." : "Log in"}
        </Button>
        <div className="flex justify-between text-sm">
          <Link href="/forgot-password" className="underline">
            Forgot password?
          </Link>
          <Link href="/register" className="underline">
            Create an account
          </Link>
        </div>
      </form>
      {state &&
      !state.ok &&
      state.code === "email_not_confirmed" &&
      saved.email ? (
        <ResendVerification email={saved.email} />
      ) : null}
    </div>
  );
}
