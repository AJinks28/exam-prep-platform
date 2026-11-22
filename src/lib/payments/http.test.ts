import { describe, expect, it } from "vitest";
import {
  activationResponse,
  isJsonContentType,
  readJsonBody,
} from "@/lib/payments/http";

describe("isJsonContentType", () => {
  it("accepts application/json, with or without parameters, in any case", () => {
    expect(isJsonContentType("application/json")).toBe(true);
    expect(isJsonContentType("application/json; charset=utf-8")).toBe(true);
    expect(isJsonContentType("Application/JSON")).toBe(true);
  });

  // A cross-site HTML form can only send these three; none needs a CORS preflight, so
  // none may carry a payment request on the visitor's cookies.
  it("refuses what a cross-site form can send", () => {
    expect(isJsonContentType("text/plain")).toBe(false);
    expect(isJsonContentType("text/plain;charset=UTF-8")).toBe(false);
    expect(isJsonContentType("application/x-www-form-urlencoded")).toBe(false);
    expect(isJsonContentType("multipart/form-data; boundary=x")).toBe(false);
  });

  it("refuses a missing header and lookalikes", () => {
    expect(isJsonContentType(null)).toBe(false);
    expect(isJsonContentType("")).toBe(false);
    expect(isJsonContentType("application/jsonp")).toBe(false);
    expect(isJsonContentType("text/plain; application/json")).toBe(false);
    expect(isJsonContentType("application/json-patch+json")).toBe(false);
  });
});

describe("activationResponse", () => {
  const ENDS = "2026-12-20T10:00:00.123456+00:00";

  it("answers a new activation and a repeat with the same shape", () => {
    const first = activationResponse({
      result: "activated",
      subscription_id: "x",
      ends_at: ENDS,
    });
    const again = activationResponse({
      result: "already_active",
      ends_at: ENDS,
    });
    expect(first).toEqual({
      status: 200,
      body: { status: "active", endsAt: ENDS },
    });
    expect(again).toEqual(first);
  });

  it("does not tell the browser anything it did not need (no ids)", () => {
    const { body } = activationResponse({
      result: "activated",
      subscription_id: "secret-id",
      ends_at: ENDS,
    });
    expect(JSON.stringify(body)).not.toContain("secret-id");
  });

  it("refuses a refunded payment", () => {
    expect(activationResponse({ result: "not_payable" }).status).toBe(409);
  });

  it("tells a student who paid for a plan they already had that the payment was received (DEC-74)", () => {
    const answer = activationResponse({ result: "duplicate_plan" });
    expect(answer.status).toBe(409);
    const error = String((answer.body as { error: string }).error);
    expect(error).toMatch(/already bought this plan/);
    expect(error).toMatch(/payment was received/);
    expect(error).toMatch(/refunded/);
    // Not shown as an activation, and not a server problem to retry.
    expect(answer.body).not.toHaveProperty("status");
  });

  it("treats results that cannot happen on this path as a server problem", () => {
    for (const result of [
      "unknown_order",
      "amount_mismatch",
      "duplicate_event",
      "something_new",
    ]) {
      expect(activationResponse({ result }).status).toBe(500);
    }
  });

  it("treats an answer that is not a result as a server problem", () => {
    for (const value of [
      null,
      undefined,
      "activated",
      5,
      [],
      {},
      { result: 1 },
    ]) {
      expect(activationResponse(value).status).toBe(500);
    }
  });

  it("refuses an activation without an end date rather than invent one", () => {
    expect(activationResponse({ result: "activated" }).status).toBe(500);
    expect(
      activationResponse({ result: "already_active", ends_at: 12 }).status,
    ).toBe(500);
  });
});

describe("readJsonBody", () => {
  const post = (body: string, contentType: string | null) =>
    new Request("http://localhost/api/x", {
      method: "POST",
      headers: contentType ? { "content-type": contentType } : {},
      body,
    });

  it("returns the parsed body of a JSON request", async () => {
    const read = await readJsonBody(post('{"planId":"p"}', "application/json"));
    expect(read).toEqual({ ok: true, body: { planId: "p" } });
  });

  it("answers 415 to a body that is not declared as JSON, even if it parses", async () => {
    for (const type of [
      "text/plain",
      "application/x-www-form-urlencoded",
      null,
    ]) {
      const read = await readJsonBody(post('{"planId":"p"}', type));
      expect(read.ok).toBe(false);
      if (!read.ok) expect(read.answer.status).toBe(415);
    }
  });

  it("answers 400 to JSON that does not parse", async () => {
    const read = await readJsonBody(post("{nope", "application/json"));
    expect(read.ok).toBe(false);
    if (!read.ok) expect(read.answer.status).toBe(400);
  });
});
