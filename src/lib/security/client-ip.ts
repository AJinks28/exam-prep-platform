import { isIP } from "node:net";

// How many proxies sit in front of the app and add their own X-Forwarded-For entry. Each
// proxy appends the address it received the request from, so the entry that can be
// trusted is the one the LAST trusted proxy added: the last one when there is one proxy.
// Anything a visitor sends in front of it is ignored. If a CDN is put in front of the host
// later, this number changes (a wrong value makes every visitor look like the proxy).
export const TRUSTED_PROXY_HOPS = 1;

// The visitor's address, or null when it cannot be told (no proxy header, as in local
// development, or a value that is not an address). Callers treat null as "do not limit
// by address", never as one shared address.
export function clientIp(headers: Pick<Headers, "get">): string | null {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded !== null) {
    const parts = forwarded
      .split(",")
      .map((part) => part.trim())
      .filter((part) => part !== "");
    const entry = parts[parts.length - TRUSTED_PROXY_HOPS];
    return entry !== undefined && isIP(entry) !== 0
      ? entry.toLowerCase()
      : null;
  }
  const real = headers.get("x-real-ip")?.trim();
  return real !== undefined && isIP(real) !== 0 ? real.toLowerCase() : null;
}
