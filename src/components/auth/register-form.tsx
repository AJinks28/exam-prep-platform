"use client";

import Link from "next/link";
import { useActionState } from "react";
import { FormField } from "@/components/auth/form-field";
import { useSavedFields } from "@/components/auth/use-saved-fields";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { register } from "@/lib/auth/actions";

export function RegisterForm() {
  const [state, action, pending] = useActionState(register, undefined);
  const { saved, onSubmit } = useSavedFields([
    "fullName",
    "email",
    "mobile",
    "referralCode",
  ]);
  const errors = state && !state.ok ? state.fieldErrors : undefined;

  if (state?.ok) {
    return (
      <Alert>
        <AlertTitle>Check your email</AlertTitle>
        <AlertDescription>
          If the address can be registered, we have sent a verification link.
          Open it to confirm your account, then{" "}
          <Link href="/login" className="underline">
            log in
          </Link>
          .
        </AlertDescription>
      </Alert>
    );
  }

  return (
    <form action={action} onSubmit={onSubmit} className="space-y-4" noValidate>
      <FormField
        name="fullName"
        label="Full name"
        autoComplete="name"
        defaultValue={saved.fullName}
        errors={errors?.fullName}
      />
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
        name="mobile"
        label="Mobile number"
        type="tel"
        inputMode="tel"
        autoComplete="tel-national"
        hint="10-digit Indian number, for example 98765 43210."
        defaultValue={saved.mobile}
        errors={errors?.mobile}
      />
      <FormField
        name="password"
        label="Password"
        type="password"
        autoComplete="new-password"
        hint="At least 8 characters."
        errors={errors?.password}
      />
      <FormField
        name="confirmPassword"
        label="Confirm password"
        type="password"
        autoComplete="new-password"
        errors={errors?.confirmPassword}
      />
      <FormField
        name="referralCode"
        label="Referral code"
        required={false}
        defaultValue={saved.referralCode}
        errors={errors?.referralCode}
      />
      {state && !state.ok ? (
        <Alert variant="destructive">
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      ) : null}
      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? "Creating account..." : "Create account"}
      </Button>
      <p className="text-center text-sm">
        Already registered?{" "}
        <Link href="/login" className="underline">
          Log in
        </Link>
      </p>
    </form>
  );
}
