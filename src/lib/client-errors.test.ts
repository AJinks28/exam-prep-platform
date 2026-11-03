import { describe, expect, it } from "vitest";
import { CONNECTION_ERROR, isRedirectError } from "@/lib/client-errors";

describe("isRedirectError", () => {
  it("recognises the error a redirecting server action produces", () => {
    expect(
      isRedirectError({ digest: "NEXT_REDIRECT;replace;/practice/1;307;" }),
    ).toBe(true);
    const error = Object.assign(new Error("NEXT_REDIRECT"), {
      digest: "NEXT_REDIRECT;push;/x;303;",
    });
    expect(isRedirectError(error)).toBe(true);
  });

  it("does not mistake a network failure or other error for a redirect", () => {
    expect(isRedirectError(new TypeError("Failed to fetch"))).toBe(false);
    expect(isRedirectError(new Error("NEXT_REDIRECT"))).toBe(false);
    expect(isRedirectError({ digest: "NEXT_NOT_FOUND" })).toBe(false);
    expect(isRedirectError({ digest: 42 })).toBe(false);
    expect(isRedirectError(null)).toBe(false);
    expect(isRedirectError(undefined)).toBe(false);
    expect(isRedirectError("NEXT_REDIRECT")).toBe(false);
  });

  it("has a message that says what to do", () => {
    expect(CONNECTION_ERROR).toContain("try again");
  });
});
