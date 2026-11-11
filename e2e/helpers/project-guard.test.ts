import { describe, expect, it } from "vitest";
import { checkProjectRef } from "./project-guard";

const URL_OF = (ref: string) => `https://${ref}.supabase.co`;

describe("checkProjectRef", () => {
  it("does nothing when E2E_PROJECT_REF is not set (the guard is opt-in)", () => {
    expect(checkProjectRef(URL_OF("abc"), undefined)).toBeNull();
    expect(checkProjectRef(URL_OF("abc"), "")).toBeNull();
    expect(checkProjectRef(URL_OF("abc"), "   ")).toBeNull();
    expect(checkProjectRef(undefined, undefined)).toBeNull();
  });

  it("allows the project it names", () => {
    expect(checkProjectRef(URL_OF("abc123"), "abc123")).toBeNull();
    expect(checkProjectRef(`${URL_OF("abc123")}/`, "abc123")).toBeNull();
    expect(checkProjectRef(`${URL_OF("abc123")}/rest/v1`, "abc123")).toBeNull();
  });

  it("ignores capital letters and surrounding spaces in what it is given", () => {
    expect(checkProjectRef(URL_OF("abc123"), " ABC123 ")).toBeNull();
    expect(checkProjectRef("https://ABC123.supabase.co", "abc123")).toBeNull();
  });

  it("refuses any other project", () => {
    expect(checkProjectRef(URL_OF("prodref"), "devref")).not.toBeNull();
  });

  it("refuses a name that only starts or ends like the right one", () => {
    expect(checkProjectRef(URL_OF("devref2"), "devref")).not.toBeNull();
    expect(checkProjectRef(URL_OF("xdevref"), "devref")).not.toBeNull();
    expect(checkProjectRef(URL_OF("dev"), "devref")).not.toBeNull();
  });

  it("refuses a host that merely contains the right name", () => {
    expect(
      checkProjectRef("https://devref.supabase.co.example.com", "devref"),
    ).not.toBeNull();
    expect(
      checkProjectRef("https://devref.supabase.co@example.com", "devref"),
    ).not.toBeNull();
    expect(
      checkProjectRef("https://example.com/devref.supabase.co", "devref"),
    ).not.toBeNull();
  });

  it("refuses anything that is not a Supabase project address", () => {
    expect(checkProjectRef("http://127.0.0.1:54321", "devref")).not.toBeNull();
    expect(checkProjectRef("https://db.example.com", "devref")).not.toBeNull();
  });

  it("refuses when the address is missing or not an address", () => {
    expect(checkProjectRef(undefined, "devref")).not.toBeNull();
    expect(checkProjectRef("", "devref")).not.toBeNull();
    expect(checkProjectRef("not a url", "devref")).not.toBeNull();
  });

  it("refuses a full address given where the name belongs", () => {
    expect(checkProjectRef(URL_OF("devref"), URL_OF("devref"))).not.toBeNull();
  });

  it("never repeats either value in its message", () => {
    const message = checkProjectRef(URL_OF("prodsecretref"), "devref");
    expect(message).not.toContain("prodsecretref");
    expect(message).not.toContain("devref");
  });
});
