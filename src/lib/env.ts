import "server-only";
import { z } from "zod";

// Empty strings (as in .env.example) count as "not set".
const optionalString = z.preprocess(
  (value) => (value === "" ? undefined : value),
  z.string().min(1).optional(),
);

// The Razorpay values stay optional on purpose: a site without them still runs. The
// plans page then keeps Buy disabled, and the payment routes answer 503 (razorpayConfig
// in lib/payments/razorpay.ts is where they are required, W4-02).
const schema = z.object({
  // Not used yet: the email templates build links from the Supabase Site URL. Kept
  // for when the app needs to build absolute URLs itself.
  NEXT_PUBLIC_SITE_URL: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.url().optional(),
  ),
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(1),
  SUPABASE_SECRET_KEY: z.string().min(1),
  NEXT_PUBLIC_RAZORPAY_KEY_ID: optionalString,
  RAZORPAY_KEY_SECRET: optionalString,
  RAZORPAY_WEBHOOK_SECRET: optionalString,
});

function loadEnv() {
  const result = schema.safeParse(process.env);
  if (!result.success) {
    // Names only: never echo values, they may be secrets.
    const names = [
      ...new Set(result.error.issues.map((issue) => issue.path.join("."))),
    ];
    throw new Error(
      `Invalid or missing environment variables: ${names.join(", ")}. See .env.example.`,
    );
  }
  return result.data;
}

// All env access goes through here. Server-only, so secrets cannot reach the
// client bundle; the browser never needs env values (DEC-06).
export const env = loadEnv();
