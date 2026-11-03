// What the client shows when a server action never answers (the network dropped, a
// timeout, the server restarted). Without a try/catch around the call, a rejected
// promise inside startTransition is thrown at render and replaces the whole page with
// the error page, losing what the person was doing.
export const CONNECTION_ERROR =
  "Could not reach the server. Check your connection and try again.";

// A server action that calls redirect() reaches the client as an error carrying this
// digest. That is navigation, not a failure: callers rethrow it.
export function isRedirectError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const digest = (error as { digest?: unknown }).digest;
  return typeof digest === "string" && digest.startsWith("NEXT_REDIRECT");
}
