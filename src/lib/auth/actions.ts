"use server";

import { redirect } from "next/navigation";
import { normalizeReferralCode } from "@/lib/referrals";
import { z } from "zod";
import type { ActionResult } from "@/lib/action-result";
import {
  checkDevice,
  clearDeviceCookie,
  revokeDeviceSessions,
  startDeviceSession,
} from "@/lib/auth/device";
import { homePath, safeNextPath } from "@/lib/auth/redirect";
import { releaseLockIfOwner } from "@/lib/auth/session-health";
import { signUpData } from "@/lib/auth/signup-data";
import {
  classifyExistingSignup,
  STALE_SIGNUP_MINUTES,
} from "@/lib/auth/stale-signup";
import { authLimits } from "@/lib/security/auth-limits";
import { requestIp } from "@/lib/security/request-ip";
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
  // Before anything is read or sent anywhere (DEC-71).
  if (!authLimits.registrationAllowed(await requestIp())) {
    return { ok: false, error: RATE_LIMITED };
  }
  const parsed = registerSchema.safeParse(
    readFields(formData, [
      "fullName",
      "email",
      "mobile",
      "collegeName",
      "city",
      "state",
      "password",
      "confirmPassword",
      "referralCode",
      "acceptTerms",
    ]),
  );
  if (!parsed.success) return invalid(parsed.error);
  const {
    fullName,
    email,
    mobile,
    collegeName,
    city,
    state,
    password,
    referralCode,
  } = parsed.data;

  // Anonymous visitors cannot read profiles, so check with the admin client.
  const admin = createAdminClient();

  // A referral code must be a student's code (DEC-83): a mistyped one is said now, while
  // it can be corrected, because it cannot be added after the account exists.
  if (referralCode) {
    const { data: referrer, error: referrerError } = await admin
      .from("profiles")
      .select("id")
      .eq("referral_code", normalizeReferralCode(referralCode))
      .eq("role", "student")
      .maybeSingle();
    if (referrerError) {
      logAuthError("register-referral", referrerError);
      return { ok: false, error: GENERIC_ERROR };
    }
    if (!referrer) {
      return {
        ok: false,
        error: "Please fix the highlighted fields.",
        fieldErrors: {
          referralCode: [
            "This referral code is not valid. Check it with your friend, or leave it empty.",
          ],
        },
      };
    }
  }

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
    // The number belongs to an account. Only one that never confirmed its email AND
    // has been waiting a while is replaced (a mistyped address, an abandoned signup:
    // nobody can ever log in to it). A recent unconfirmed one is left alone, so
    // nobody can cancel a signup that is still waiting for its verification email.
    const { data: owner, error: ownerError } =
      await admin.auth.admin.getUserById(existing.id);
    if (ownerError || !owner.user) {
      logAuthError("register-owner", ownerError ?? {});
      return { ok: false, error: GENERIC_ERROR };
    }
    const state = classifyExistingSignup(owner.user);
    if (state === "confirmed") {
      return {
        ok: false,
        error: "Please fix the highlighted fields.",
        fieldErrors: { mobile: ["This mobile number is already registered."] },
      };
    }
    if (state === "pending") {
      return {
        ok: false,
        error: "Please fix the highlighted fields.",
        fieldErrors: {
          mobile: [
            `A sign-up with this number is waiting for email verification. Check your email. If it never arrived, log in with that email to ask for a new link, or try again in about ${STALE_SIGNUP_MINUTES / 60} hours.`,
          ],
        },
      };
    }
    const { error: deleteError } = await admin.auth.admin.deleteUser(
      existing.id,
    );
    if (deleteError) {
      logAuthError("register-replace", deleteError);
      return { ok: false, error: GENERIC_ERROR };
    }
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signUp({
    email,
    password,
    // The signup trigger copies these into profiles (migrations 2, 3 and 17).
    options: {
      data: signUpData({
        fullName,
        mobile,
        collegeName,
        city,
        state,
        referralCode,
      }),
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
    // Supabase rejects addresses it knows cannot receive mail, which zod's format
    // check cannot tell (a made-up domain, for example).
    if (error.code === "email_address_invalid") {
      return {
        ok: false,
        error: "Please fix the highlighted fields.",
        fieldErrors: {
          email: ["Enter an email address that can receive mail."],
        },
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

  // Failed attempts are limited per address and per address and email (DEC-71). The same
  // answer for an address that has no account: the count does not look at the account.
  const ip = await requestIp();
  if (!authLimits.beginLogin(ip, parsed.data.email)) {
    return { ok: false, error: RATE_LIMITED };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data);

  if (error) {
    if (error.code === "email_not_confirmed") {
      // The password was right: the attempt is not a failure.
      authLimits.endLogin(ip, parsed.data.email, "ok");
      return {
        ok: false,
        error:
          "Your email is not verified yet. Open the verification link we emailed you, then log in.",
        code: "email_not_confirmed",
      };
    }
    if (error.code === "invalid_credentials") {
      authLimits.endLogin(ip, parsed.data.email, "failed");
      return { ok: false, error: "Incorrect email or password." };
    }
    authLimits.endLogin(ip, parsed.data.email, "error");
    logAuthError("login", error);
    if (error.code === "over_request_rate_limit") {
      return { ok: false, error: RATE_LIMITED };
    }
    return { ok: false, error: GENERIC_ERROR };
  }

  authLimits.endLogin(ip, parsed.data.email, "ok");

  // Single-device lock (section 10.3). Students only; admins are exempt (DEC-13).
  // Fail closed: if the lock cannot be set up, do not leave them logged in.
  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", data.user.id)
    .maybeSingle();
  if (profileError || !profile) {
    await supabase.auth.signOut({ scope: "local" });
    console.error("[auth:login-profile]", profileError?.code ?? "missing");
    return { ok: false, error: GENERIC_ERROR };
  }
  if (profile.role === "student") {
    try {
      await startDeviceSession(data.user.id);
    } catch (e) {
      await supabase.auth.signOut({ scope: "local" });
      console.error("[auth:login-device]", e instanceof Error ? e.message : e);
      return { ok: false, error: GENERIC_ERROR };
    }
    // Revokes the other devices' refresh tokens. Their access tokens live on until
    // they expire, which is why requireUser() also checks the device row.
    await supabase.auth.signOut({ scope: "others" });
  }

  // Where they were heading, else their own home: an admin has no student dashboard.
  redirect(safeNextPath(fields.next, homePath(profile.role)));
}

export async function logout(): Promise<void> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (data?.claims) {
    try {
      // Only release the lock if this browser owns it. A device that was already
      // replaced must not revoke the new device's row when its user logs out.
      await releaseLockIfOwner(data.claims.sub, {
        checkDevice,
        revoke: revokeDeviceSessions,
      });
    } catch (e) {
      // Still sign out locally; the stale row is replaced at the next login.
      console.error("[auth:logout-revoke]", e instanceof Error ? e.message : e);
    }
  }
  await clearDeviceCookie();
  await supabase.auth.signOut({ scope: "local" });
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

  // Mail is limited per address and per email, counted whether or not the account exists
  // (DEC-71), so the answer reveals nothing and nobody can be mail-bombed.
  if (!authLimits.mailAllowed("reset", await requestIp(), parsed.data.email)) {
    return { ok: false, error: RATE_LIMITED };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(
    parsed.data.email,
  );

  if (error) {
    logAuthError("forgot-password", error);
    // Only the per-IP limit (it does not depend on the account) is shown. The email
    // limits apply per account, so telling them apart would reveal which addresses
    // have one; they get the same success answer as an unknown address.
    if (error.code === "over_request_rate_limit") {
      return { ok: false, error: RATE_LIMITED };
    }
  }

  // Same answer whether or not the address has an account, or the mail could be sent.
  return { ok: true, data: undefined };
}

export async function resendVerification(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  const parsed = forgotPasswordSchema.safeParse(
    readFields(formData, ["email"]),
  );
  if (!parsed.success) return invalid(parsed.error);

  if (!authLimits.mailAllowed("resend", await requestIp(), parsed.data.email)) {
    return { ok: false, error: RATE_LIMITED };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.resend({
    type: "signup",
    email: parsed.data.email,
  });
  if (error) {
    logAuthError("resend-verification", error);
    if (error.code === "over_request_rate_limit") {
      return { ok: false, error: RATE_LIMITED };
    }
  }

  // Same answer whether or not the address has a sign-up waiting for verification.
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

  // Change the password first. A rejected password (same as before, too weak)
  // must not cost the user their device lock.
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

  // The password changed: release the device lock and end every session,
  // including other devices (AC-AUTH-04, section 10.1). If the revoke fails the
  // global sign-out below still kills the refresh tokens, so the old device only
  // keeps working until its access token expires (RISK-15). Log it, and go on.
  try {
    await revokeDeviceSessions(claims.claims.sub);
  } catch (e) {
    console.error("[auth:reset-revoke]", e instanceof Error ? e.message : e);
  }
  await clearDeviceCookie();
  const { error: signOutError } = await supabase.auth.signOut({
    scope: "global",
  });
  if (signOutError) logAuthError("reset-signout", signOutError);
  redirect("/login?reset=1");
}
