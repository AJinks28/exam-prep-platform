import { describe, expect, it } from "vitest";
import { clientIp, TRUSTED_PROXY_HOPS } from "@/lib/security/client-ip";

const h = (values: Record<string, string>) => ({
  get: (name: string) => values[name.toLowerCase()] ?? null,
});

describe("clientIp", () => {
  it("takes the address the one trusted proxy added: the last entry", () => {
    expect(TRUSTED_PROXY_HOPS).toBe(1);
    expect(clientIp(h({ "x-forwarded-for": "198.51.100.7" }))).toBe(
      "198.51.100.7",
    );
    expect(
      clientIp(h({ "x-forwarded-for": "203.0.113.5, 198.51.100.7" })),
    ).toBe("198.51.100.7");
  });

  it("ignores what a visitor puts in front: a forged first entry changes nothing", () => {
    const real = clientIp(h({ "x-forwarded-for": "198.51.100.7" }));
    const forged = clientIp(
      h({ "x-forwarded-for": "1.2.3.4, 9.9.9.9, 198.51.100.7" }),
    );
    expect(forged).toBe(real);
  });

  it("reads an IPv6 address and lower-cases it", () => {
    expect(clientIp(h({ "x-forwarded-for": "2001:DB8::1" }))).toBe(
      "2001:db8::1",
    );
  });

  it("is null for something that is not an address, never the text itself", () => {
    expect(clientIp(h({ "x-forwarded-for": "not-an-address" }))).toBeNull();
    expect(clientIp(h({ "x-forwarded-for": "198.51.100.7:8080" }))).toBeNull();
    expect(clientIp(h({ "x-forwarded-for": "<script>" }))).toBeNull();
    expect(clientIp(h({ "x-forwarded-for": "" }))).toBeNull();
    expect(clientIp(h({ "x-forwarded-for": " , " }))).toBeNull();
  });

  it("does not fall back to an earlier entry when the last is not an address", () => {
    expect(
      clientIp(h({ "x-forwarded-for": "198.51.100.7, garbage" })),
    ).toBeNull();
  });

  it("uses x-real-ip only when there is no x-forwarded-for", () => {
    expect(clientIp(h({ "x-real-ip": "198.51.100.9" }))).toBe("198.51.100.9");
    expect(
      clientIp(
        h({ "x-forwarded-for": "198.51.100.7", "x-real-ip": "198.51.100.9" }),
      ),
    ).toBe("198.51.100.7");
    expect(clientIp(h({ "x-real-ip": "nope" }))).toBeNull();
  });

  it("is null with no proxy header at all (local development)", () => {
    expect(clientIp(h({}))).toBeNull();
  });
});
