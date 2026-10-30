import "server-only";
import { cookies, headers } from "next/headers";
import {
  DEVICE_COOKIE_NAME,
  deviceCookieOptions,
  deviceTokenMatches,
  generateDeviceToken,
  hashDeviceToken,
} from "@/lib/auth/device-token";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

// Single-device lock, database side (section 10.3). Students only; admins are
// exempt (DEC-13). Call from server actions and route handlers: cookies cannot be
// written while a page renders.

// Makes this browser the user's one active device. Any other device stops
// matching on its next request.
export async function startDeviceSession(userId: string) {
  const token = generateDeviceToken();
  const userAgent = (await headers()).get("user-agent")?.slice(0, 512);

  const { error } = await createAdminClient().rpc("rotate_device_session", {
    p_user_id: userId,
    p_token_hash: hashDeviceToken(token),
    p_user_agent: userAgent ?? "unknown",
  });
  if (error) throw new Error(`rotate_device_session failed: ${error.code}`);

  (await cookies()).set(DEVICE_COOKIE_NAME, token, deviceCookieOptions);
}

// Does this browser's cookie match the user's single active row? Uses the user
// client: device_sessions allows users to read their own rows (RLS). Throws if
// the check itself fails, so a database problem is an error page and not a
// silent sign-out (or a silent pass).
export async function checkDevice(userId: string) {
  const token = (await cookies()).get(DEVICE_COOKIE_NAME)?.value;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("device_sessions")
    .select("token_hash, last_seen_at")
    .eq("user_id", userId)
    .is("revoked_at", null)
    .maybeSingle();
  if (error) throw new Error(`device check failed: ${error.code}`);

  return {
    matches: deviceTokenMatches(token, data?.token_hash),
    lastSeenAt: data?.last_seen_at ?? null,
  };
}

// Best effort: a failure here must not break the page.
export async function touchDeviceSession(userId: string) {
  const { error } = await createAdminClient()
    .from("device_sessions")
    .update({ last_seen_at: new Date().toISOString() })
    .eq("user_id", userId)
    .is("revoked_at", null);
  if (error) console.error("[device:touch]", error.code ?? "unknown");
}

// Revokes by user id, not by cookie, so it also works when the cookie is gone
// (password reset on another browser). Throws on failure: callers on security
// paths must not carry on as if the lock were released.
export async function revokeDeviceSessions(userId: string) {
  const { error } = await createAdminClient()
    .from("device_sessions")
    .update({ revoked_at: new Date().toISOString() })
    .eq("user_id", userId)
    .is("revoked_at", null);
  if (error) throw new Error(`revoke device sessions failed: ${error.code}`);
}

export async function clearDeviceCookie() {
  (await cookies()).delete(DEVICE_COOKIE_NAME);
}
