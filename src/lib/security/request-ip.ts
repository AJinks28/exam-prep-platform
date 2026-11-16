import "server-only";
import { headers } from "next/headers";
import { clientIp } from "@/lib/security/client-ip";

let lastWarning = 0;

// The visitor's address for the request being served, or null (see clientIp). In
// production a missing address means the proxy is not reporting it (or the app is
// reached around the proxy): every address limit is then off, so say so, at most once a
// minute, where the operator will see it (W5-06 checks it on the real host).
export async function requestIp(): Promise<string | null> {
  const ip = clientIp(await headers());
  if (ip === null && process.env.NODE_ENV === "production") {
    const now = Date.now();
    if (now - lastWarning > 60_000) {
      lastWarning = now;
      console.error("[security:no-client-address] address limits are off");
    }
  }
  return ip;
}
