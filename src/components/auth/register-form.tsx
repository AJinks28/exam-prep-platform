"use client";

import Link from "next/link";
import { useActionState } from "react";
import { FormField } from "@/components/auth/form-field";
import { SelectField } from "@/components/auth/select-field";
import { useSavedFields } from "@/components/auth/use-saved-fields";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { register } from "@/lib/auth/actions";
import { INDIAN_STATES_AND_UTS } from "@/lib/india-states";

export function RegisterForm() {
  const [state, action, pending] = useActionState(register, undefined);
  const { saved, onSubmit } = useSavedFields([
    "fullName",
    "email",
    "mobile",
    "collegeName",
    "city",
    "state",
    "referralCode",
    "acceptTerms",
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
        name="collegeName"
        label="College name"
        autoComplete="organization"
        defaultValue={saved.collegeName}
        errors={errors?.collegeName}
      />
      <FormField
        name="city"
        label="City"
        autoComplete="address-level2"
        defaultValue={saved.city}
        errors={errors?.city}
      />
      <SelectField
        name="state"
        label="State"
        placeholder="Choose your state"
        options={INDIAN_STATES_AND_UTS}
        autoComplete="address-level1"
        defaultValue={saved.state}
        errors={errors?.state}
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
      <div className="space-y-2">
        <div className="flex items-start gap-2">
          <input
            id="acceptTerms"
            name="acceptTerms"
            type="checkbox"
            required
            defaultChecked={saved.acceptTerms === "on"}
            aria-invalid={errors?.acceptTerms?.length ? true : undefined}
            aria-describedby={
              errors?.acceptTerms?.length ? "acceptTerms-error" : undefined
            }
            className="mt-0.5 size-4 shrink-0"
          />
          <Label htmlFor="acceptTerms" className="font-normal leading-snug">
            <span>
              I accept the{" "}
              <Link
                href="/terms"
                target="_blank"
                rel="noopener"
                className="underline"
              >
                Terms &amp; Conditions
              </Link>{" "}
              and the{" "}
              <Link
                href="/privacy"
                target="_blank"
                rel="noopener"
                className="underline"
              >
                Privacy Policy
              </Link>{" "}
              (both open in a new tab).
            </span>
          </Label>
        </div>
        {errors?.acceptTerms?.length ? (
          <p id="acceptTerms-error" className="text-destructive text-sm">
            {errors.acceptTerms[0]}
          </p>
        ) : null}
      </div>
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
