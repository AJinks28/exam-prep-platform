import type { CookieOptions } from "@supabase/ssr";

// Section 9: httpOnly, sameSite=lax, secure in production. httpOnly is safe
// because no browser Supabase client reads the session (DEC-06); all auth
// goes through server actions.
export const authCookieOptions: CookieOptions = {
  httpOnly: true,
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
  path: "/",
};
