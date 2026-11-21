// Pure decisions behind the payment route handlers (section 12).

// Only a JSON body is read. A cross-site HTML form can send text/plain, form-urlencoded
// or multipart without a CORS preflight, so a body that is JSON in all but its header
// could ride the visitor's cookies; fetch() with application/json cannot be sent
// cross-site without the browser asking this server first, which it never allows.
export function isJsonContentType(contentType: string | null): boolean {
  if (!contentType) return false;
  return contentType.split(";")[0].trim().toLowerCase() === "application/json";
}

export type JsonAnswer = { status: number; body: Record<string, unknown> };

const SERVER_PROBLEM: JsonAnswer = {
  status: 500,
  body: {
    error:
      "We could not activate your plan yet. Your payment is safe: please try again in a minute.",
  },
};

// What the verify route answers for what activate_payment returned. A new activation and
// a repeat (the webhook got there first, or a retry) look the same to the browser. Every
// other result is impossible on this path (it passes no event and no amount) and is a
// server problem, never reported to the student as their mistake.
export function activationResponse(result: unknown): JsonAnswer {
  if (typeof result !== "object" || result === null || Array.isArray(result)) {
    return SERVER_PROBLEM;
  }
  const { result: kind, ends_at: endsAt } = result as Record<string, unknown>;
  if (kind === "activated" || kind === "already_active") {
    if (typeof endsAt !== "string") return SERVER_PROBLEM;
    return { status: 200, body: { status: "active", endsAt } };
  }
  if (kind === "not_payable") {
    return {
      status: 409,
      body: { error: "This payment cannot be used to start a plan." },
    };
  }
  // A plan that can be bought once, bought a second time by the same person (a race past
  // the check at create-order, or two accounts of one person): the money was taken and
  // recorded, no second plan was made, and a person refunds it by hand (DEC-74).
  if (kind === "duplicate_plan") {
    return {
      status: 409,
      body: {
        error:
          "You have already bought this plan, so this payment could not start another one. Your payment was received: contact us with the payment id to have it refunded.",
      },
    };
  }
  return SERVER_PROBLEM;
}

// The JSON body of a payment request, or the answer to give instead.
export async function readJsonBody(
  request: Request,
): Promise<{ ok: true; body: unknown } | { ok: false; answer: JsonAnswer }> {
  if (!isJsonContentType(request.headers.get("content-type"))) {
    return {
      ok: false,
      answer: { status: 415, body: { error: "Send the request as JSON." } },
    };
  }
  try {
    return { ok: true, body: await request.json() };
  } catch {
    return {
      ok: false,
      answer: {
        status: 400,
        body: { error: "The request could not be read." },
      },
    };
  }
}
