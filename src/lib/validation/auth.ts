import { z } from "zod";
import { INDIAN_STATES_AND_UTS } from "@/lib/india-states";

const email = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email("Enter a valid email address."));

// Section 10.1: minimum 8 characters. The upper bound is bcrypt's limit of 72
// BYTES, so multibyte characters (for example accented letters, emoji) count more.
const password = z
  .string()
  .min(8, "Use at least 8 characters.")
  .refine((value) => new TextEncoder().encode(value).length <= 72, {
    message: "Use at most 72 characters.",
  });

// Indian mobile: 10 digits starting 6-9, optionally typed with +91 or 91 and
// spaces or dashes. Stored as +91XXXXXXXXXX (section 8).
export const mobileSchema = z
  .string()
  .trim()
  .transform((value) => value.replace(/[\s-]/g, ""))
  .pipe(
    z
      .string()
      .regex(
        /^(?:\+?91)?[6-9]\d{9}$/,
        "Enter a valid 10-digit Indian mobile number.",
      ),
  )
  .transform((value) => `+91${value.slice(-10)}`);

// Optional, trimmed, otherwise stored as typed. Empty means not provided.
const referralCode = z
  .string()
  .trim()
  .max(50, "Use at most 50 characters.")
  .transform((value) => (value === "" ? undefined : value))
  .optional();

// A student detail typed as one line (DEC-72): every run of spaces, tabs, line breaks
// or other control characters becomes one space and the ends are trimmed, so the admin's
// later download has one spelling. Zero width characters (U+200B, U+2060) show nothing and
// are removed, so a value of only those is refused; the joiners U+200C and U+200D stay,
// because some Indian scripts need them. A lone surrogate (not text) becomes U+FFFD, since
// the sign-up data is JSON and a lone one would make it fail. The length is measured after
// all that, as the database check is (migration 17).
function oneLineText(label: string, min: number, max: number) {
  return z
    .string({ error: `Enter your ${label}.` })
    .transform((value) =>
      value
        .toWellFormed()
        .replace(/[\u200B\u2060]/gu, "")
        .replace(/[\s\p{Cc}]+/gu, " ")
        .trim(),
    )
    .pipe(
      z
        .string()
        .min(min, `Enter your ${label}.`)
        .max(max, `Use at most ${max} characters.`),
    );
}

const collegeName = oneLineText("college name", 2, 150);
const city = oneLineText("city", 2, 80);
// Exactly one of the list's own spellings: the select sends them, and a direct post
// with anything else is refused.
const state = z.enum(INDIAN_STATES_AND_UTS, { error: "Choose your state." });

// The box on the register form (OQ-26, DEC-68). A browser sends "on" for a ticked
// checkbox and nothing for an unticked one, so anything but "on" is refused.
const ACCEPT_TERMS_MESSAGE =
  "Accept the Terms & Conditions and the Privacy Policy to register.";
const acceptTerms = z
  .string(ACCEPT_TERMS_MESSAGE)
  .refine((value) => value === "on", { message: ACCEPT_TERMS_MESSAGE });

export const registerSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(2, "Enter your full name.")
      .max(100, "Use at most 100 characters."),
    email,
    mobile: mobileSchema,
    collegeName,
    city,
    state,
    password,
    confirmPassword: z.string(),
    referralCode,
    acceptTerms,
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match.",
  });

export const loginSchema = z.object({
  email,
  // No length rule on login: never hint at the password policy to a guesser.
  password: z.string().min(1, "Enter your password."),
});

export const forgotPasswordSchema = z.object({ email });

export const resetPasswordSchema = z
  .object({ password, confirmPassword: z.string() })
  .refine((data) => data.password === data.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match.",
  });

// Next adds hidden fields to action form data, so rejecting unknown fields would
// break every submission. Read only the fields a schema expects and ignore the rest.
export function readFields<const K extends string>(
  formData: FormData,
  keys: readonly K[],
): Record<K, string | undefined> {
  const fields = {} as Record<K, string | undefined>;
  for (const key of keys) {
    const value = formData.get(key);
    fields[key] = typeof value === "string" ? value : undefined;
  }
  return fields;
}
