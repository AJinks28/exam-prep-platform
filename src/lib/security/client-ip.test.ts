import { describe, expect, it } from "vitest";
import {
  addressBucket,
  clientIp,
  TRUSTED_PROXY_HOPS,
} from "@/lib/security/client-ip";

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

  it("reads an IPv6 address as its /64", () => {
    expect(clientIp(h({ "x-forwarded-for": "2001:DB8::1" }))).toBe(
      "2001:db8:0:0::/64",
    );
  });

  it("is null for something that is not an address, never the text itself", () => {
    expect(clientIp(h({ "x-forwarded-for": "not-an-address" }))).toBeNull();
    expect(clientIp(h({ "x-forwarded-for": "<script>" }))).toBeNull();
    expect(clientIp(h({ "x-forwarded-for": "" }))).toBeNull();
    expect(clientIp(h({ "x-forwarded-for": " , " }))).toBeNull();
  });

  it("does not fall back to an earlier entry when the last is not an address", () => {
    expect(
      clientIp(h({ "x-forwarded-for": "198.51.100.7, garbage" })),
    ).toBeNull();
  });

  it("does not read x-real-ip at all: a visitor can write it", () => {
    expect(clientIp(h({ "x-real-ip": "198.51.100.9" }))).toBeNull();
    expect(
      clientIp(
        h({ "x-forwarded-for": "198.51.100.7", "x-real-ip": "198.51.100.9" }),
      ),
    ).toBe("198.51.100.7");
    expect(
      clientIp(
        h({ "x-forwarded-for": "garbage", "x-real-ip": "198.51.100.9" }),
      ),
    ).toBeNull();
  });

  it("reads an entry the proxy wrote with a port, instead of switching the limits off", () => {
    expect(clientIp(h({ "x-forwarded-for": "198.51.100.7:51234" }))).toBe(
      "198.51.100.7",
    );
    expect(clientIp(h({ "x-forwarded-for": "[2001:db8::1]:443" }))).toBe(
      "2001:db8:0:0::/64",
    );
    expect(clientIp(h({ "x-forwarded-for": "[2001:db8::1]" }))).toBe(
      "2001:db8:0:0::/64",
    );
    // Still nothing for text that only looks like it.
    expect(
      clientIp(h({ "x-forwarded-for": "198.51.100.7:99999999" })),
    ).toBeNull();
    expect(clientIp(h({ "x-forwarded-for": "198.51.100.7:abc" }))).toBeNull();
    expect(clientIp(h({ "x-forwarded-for": "[198.51.100.7" }))).toBeNull();
  });

  it("is null with no proxy header at all (local development)", () => {
    expect(clientIp(h({}))).toBeNull();
  });
});

describe("addressBucket", () => {
  it("leaves an IPv4 address as it is", () => {
    expect(addressBucket("198.51.100.7")).toBe("198.51.100.7");
  });

  it("puts every address of one IPv6 /64 in one bucket, so rotating through them gains nothing", () => {
    const a = addressBucket("2001:db8:1234:5678::1");
    expect(addressBucket("2001:db8:1234:5678:aaaa:bbbb:cccc:dddd")).toBe(a);
    expect(addressBucket("2001:DB8:1234:5678:0:0:0:2")).toBe(a);
    expect(addressBucket("2001:db8:1234:5679::1")).not.toBe(a);
    expect(addressBucket("2001:db8:1235:5678::1")).not.toBe(a);
  });

  it("reads compressed, expanded and zone-suffixed forms alike", () => {
    expect(addressBucket("2001:db8::1")).toBe(
      addressBucket("2001:0db8:0000:0000:0000:0000:0000:0001"),
    );
    expect(addressBucket("fe80::1%eth0")).toBe(addressBucket("fe80:0:0:0::9"));
    expect(addressBucket("::1")).toBe("0:0:0:0::/64");
  });

  it("treats an IPv4-mapped IPv6 address as the IPv4 visitor it is", () => {
    expect(addressBucket("::ffff:198.51.100.7")).toBe("198.51.100.7");
    expect(addressBucket("::FFFF:c633:6407")).toBe("198.51.100.7");
    expect(clientIp(h({ "x-forwarded-for": "::ffff:198.51.100.7" }))).toBe(
      "198.51.100.7",
    );
  });

  it("does not map other IPv6 addresses that merely end in an IPv4 tail", () => {
    expect(addressBucket("64:ff9b::198.51.100.7")).toBe("64:ff9b:0:0::/64");
  });
});
