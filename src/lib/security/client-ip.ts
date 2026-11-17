import { isIP } from "node:net";

// How many proxies sit in front of the app and add their own X-Forwarded-For entry. Each
// proxy appends the address it received the request from, so the entry that can be
// trusted is the one the LAST trusted proxy added: the last one when there is one proxy.
// Anything a visitor sends in front of it is ignored. If a CDN is put in front of the host
// later, this number changes (a wrong value makes every visitor look like the proxy).
export const TRUSTED_PROXY_HOPS = 1;

// Eight 16-bit groups of an IPv6 address that isIP() has already accepted as valid.
function ipv6Groups(address: string): number[] {
  let text = address.split("%")[0];
  const lastColon = text.lastIndexOf(":");
  const tail = text.slice(lastColon + 1);
  if (tail.includes(".")) {
    // An IPv4 tail ("::ffff:198.51.100.7") is two more groups.
    const [a, b, c, d] = tail.split(".").map(Number);
    text = `${text.slice(0, lastColon + 1)}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }
  const halves = text.split("::");
  const head = halves[0] === "" ? [] : halves[0].split(":");
  const rest =
    halves.length === 2 && halves[1] !== "" ? halves[1].split(":") : [];
  const zeros = halves.length === 2 ? 8 - head.length - rest.length : 0;
  return [...head, ...Array<string>(zeros).fill("0"), ...rest].map((group) =>
    parseInt(group, 16),
  );
}

// What a limit is counted against. An IPv4 address stands for itself; an IPv4-mapped IPv6
// address ("::ffff:198.51.100.7") is the same visitor as its IPv4 form; any other IPv6
// address stands for its /64, because one household or office holds a whole /64 and could
// otherwise rotate through 2^64 addresses to get a fresh count every time.
export function addressBucket(ip: string): string {
  if (isIP(ip) !== 6) return ip;
  const g = ipv6Groups(ip);
  if (g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff) {
    return `${g[6] >> 8}.${g[6] & 255}.${g[7] >> 8}.${g[7] & 255}`;
  }
  return `${g
    .slice(0, 4)
    .map((x) => x.toString(16))
    .join(":")}::/64`;
}

// A proxy may write the port after the address ("198.51.100.7:51234", "[2001:db8::1]:443").
function withoutPort(entry: string): string {
  const bracketed = entry.match(/^\[([^\]]+)\](?::\d{1,5})?$/);
  if (bracketed) return bracketed[1];
  const v4 = entry.match(/^(\d{1,3}(?:\.\d{1,3}){3}):\d{1,5}$/);
  return v4 ? v4[1] : entry;
}

// The visitor's address as a counting key (see addressBucket), or null when it cannot be
// told (no X-Forwarded-For, as in local development, or a last entry that is not an
// address). Callers treat null as "do not limit by address", never as one shared address.
// Only X-Forwarded-For is read: X-Real-IP is not, because a visitor can set it freely when
// the proxy does not overwrite it, and a limit that follows a header the visitor writes is
// no limit. (If the host reports the address in another header, name that header here,
// after confirming the proxy overwrites it.)
export function clientIp(headers: Pick<Headers, "get">): string | null {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded === null) return null;
  const parts = forwarded
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part !== "");
  const raw = parts[parts.length - TRUSTED_PROXY_HOPS];
  if (raw === undefined) return null;
  const entry = withoutPort(raw);
  return isIP(entry) !== 0 ? addressBucket(entry) : null;
}
