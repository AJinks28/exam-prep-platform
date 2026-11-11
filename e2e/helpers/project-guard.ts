// The opt-in production guard for the browser suite. The suite creates and deletes real
// users with the secret key, so it must only ever run against the development project.
// When E2E_PROJECT_REF is set (the project's reference, the first part of its
// `<ref>.supabase.co` address), the suite refuses to start unless the Supabase address
// in the environment is exactly that project. Unset, nothing is checked.
//
// Returns the reason to refuse, or null. The message names neither value: both come
// from the environment and a log can end up anywhere.
export function checkProjectRef(
  supabaseUrl: string | undefined,
  expectedRef: string | undefined,
): string | null {
  const expected = expectedRef?.trim().toLowerCase();
  if (!expected) return null;

  const refuse = (why: string) =>
    `E2E_PROJECT_REF is set, and ${why}. The browser suite creates and deletes users with the secret key and only runs against the project named there.`;

  let host: string;
  try {
    host = new URL(supabaseUrl ?? "").hostname.toLowerCase();
  } catch {
    return refuse("NEXT_PUBLIC_SUPABASE_URL is missing or is not an address");
  }

  // Exactly one label before .supabase.co: a longer host that merely contains the name
  // (devref.supabase.co.example.com) is somebody else's.
  const match = /^([a-z0-9-]+)\.supabase\.co$/.exec(host);
  if (!match || match[1] !== expected) {
    return refuse("NEXT_PUBLIC_SUPABASE_URL is not that project");
  }
  return null;
}
