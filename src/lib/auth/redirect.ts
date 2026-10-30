// Only same-site relative paths may be used as a post-login or post-confirm
// destination. Anything else (absolute URLs, "//host", "/\host") could send a
// user to an attacker's site after they log in.
export function safeNextPath(
  value: string | null | undefined,
  fallback = "/dashboard",
): string {
  if (!value || !value.startsWith("/")) return fallback;
  try {
    const base = "http://localhost";
    const url = new URL(value, base);
    if (url.origin !== base) return fallback;
    return url.pathname + url.search;
  } catch {
    return fallback;
  }
}
