"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import type { ActionResult } from "@/lib/action-result";
import { safeNextPath } from "@/lib/auth/redirect";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import {
  forgotPasswordSchema,
  loginSchema,
  readFields,
  registerSchema,
  resetPasswordSchema,
} from "@/lib/validation/auth";

const GENERIC_ERROR = "Something went wrong. Please try again.";
const RATE_LIMITED = "Too many attempts. Please wait a while and try again.";

function invalid(error: z.ZodError): ActionResult<never> {
  return {
    ok: false,
    error: "Please fix the highlighted fields.",
    fieldErrors: z.flattenError(error).fieldErrors,
  };
}

// Log only the error code and status: messages can contain user input.
function logAuthError(
  action: string,
  error: { code?: string; status?: number },
) {
  console.error(
    `[auth:${action}]`,
    error.code ?? "unknown",
    error.status ?? "",
  );
}

export async function register(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  const parsed = registerSchema.safeParse(
    readFields(formData, [
      "fullName",
      "email",
      "mobile",
      "password",
      "confirmPassword",
      "referralCode",
    ]),
  );
  if (!parsed.success) return invalid(parsed.error);
  const { fullName, email, mobile, password, referralCode } = parsed.data;

  // Anonymous visitors cannot read profiles, so check with the admin client.
  const admin = createAdminClient();
  const { data: existing, error: lookupError } = await admin
    .from("profiles")
    .select("id")
    .eq("mobile", mobile)
    .maybeSingle();
  if (lookupError) {
    logAuthError("register-lookup", lookupError);
    return { ok: false, error: GENERIC_ERROR };
  }
  if (existing) {
    return {
      ok: false,
      error: "Please fix the highlighted fields.",
      fieldErrors: { mobile: ["This mobile number is already registered."] },
    };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signUp({
    email,
    password,
    // The signup trigger copies these into profiles (migration 2).
    options: {
      data: {
        full_name: fullName,
        mobile,
        referral_code: referralCode ?? "",
      },
    },
  });

  if (error) {
    logAuthError("register", error);
    if (error.code === "over_email_send_rate_limit") {
      return { ok: false, error: RATE_LIMITED };
    }
    if (error.code === "weak_password") {
      return {
        ok: false,
        error: "Please fix the highlighted fields.",
        fieldErrors: { password: ["Choose a stronger password."] },
      };
    }
    // The trigger failing (for example a mobile number taken in the gap since
    // the check above) surfaces as a generic database error.
    if (error.code === "unexpected_failure") {
      return {
        ok: false,
        error:
          "Could not create the account. Check your details and try again.",
      };
    }
    return { ok: false, error: GENERIC_ERROR };
  }

  // Same result whether or not the email already had an account, so this form
  // cannot be used to find out who is registered.
  return { ok: true, data: undefined };
}

export async function login(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  const fields = readFields(formData, ["email", "password", "next"]);
  const parsed = loginSchema.safeParse(fields);
  if (!parsed.success) return invalid(parsed.error);

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);

  if (error) {
    if (error.code === "email_not_confirmed") {
      return {
        ok: false,
        error:
          "Your email is not verified yet. Open the verification link we emailed you, then log in.",
      };
    }
    if (error.code === "invalid_credentials") {
      return { ok: false, error: "Incorrect email or password." };
    }
    logAuthError("login", error);
    if (error.code === "over_request_rate_limit") {
      return { ok: false, error: RATE_LIMITED };
    }
    return { ok: false, error: GENERIC_ERROR };
  }

  // W1-07: for students, rotate the device session and set the dsid cookie here.
  redirect(safeNextPath(fields.next));
}

export async function logout(): Promise<void> {
  const supabase = await createClient();
  // W1-07: also revoke the device session row before signing out.
  await supabase.auth.signOut();
  redirect("/login");
}

export async function forgotPassword(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  const parsed = forgotPasswordSchema.safeParse(
    readFields(formData, ["email"]),
  );
  if (!parsed.success) return invalid(parsed.error);

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(
    parsed.data.email,
  );

  if (error) {
    logAuthError("forgot-password", error);
    if (
      error.code === "over_email_send_rate_limit" ||
      error.code === "over_request_rate_limit"
    ) {
      return { ok: false, error: RATE_LIMITED };
    }
  }

  // Same answer whether or not the address has an account.
  return { ok: true, data: undefined };
}

export async function resetPassword(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  const parsed = resetPasswordSchema.safeParse(
    readFields(formData, ["password", "confirmPassword"]),
  );
  if (!parsed.success) return invalid(parsed.error);

  const supabase = await createClient();
  // The reset link signs the user in (see /auth/confirm); no session means the
  // link was not used or has expired.
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims) {
    return {
      ok: false,
      error: "This reset link has expired. Request a new one.",
    };
  }

  const { error } = await supabase.auth.updateUser({
    password: parsed.data.password,
  });
  if (error) {
    logAuthError("reset-password", error);
    if (error.code === "same_password") {
      return {
        ok: false,
        error: "Please fix the highlighted fields.",
        fieldErrors: {
          password: ["Choose a password you have not used before."],
        },
      };
    }
    if (error.code === "weak_password") {
      return {
        ok: false,
        error: "Please fix the highlighted fields.",
        fieldErrors: { password: ["Choose a stronger password."] },
      };
    }
    return { ok: false, error: GENERIC_ERROR };
  }

  // Revoke every session of this user, including other devices (AC-AUTH-04).
  // W1-07: also revoke the device_sessions row.
  await supabase.auth.signOut({ scope: "global" });
  redirect("/login?reset=1");
}
