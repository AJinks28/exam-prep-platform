import "server-only";
import { env } from "@/lib/env";
import { parseRazorpayOrder } from "@/lib/payments/schemas";

// The Razorpay REST API by plain fetch (DEC-56: no SDK). Server only.

export type RazorpayConfig = { keyId: string; keySecret: string };

// The Razorpay variables are optional in the env schema (the rest of the site must run
// without them); a payment route needs both and answers "not available" without them.
export function razorpayConfig(): RazorpayConfig | null {
  const keyId = env.NEXT_PUBLIC_RAZORPAY_KEY_ID;
  const keySecret = env.RAZORPAY_KEY_SECRET;
  return keyId && keySecret ? { keyId, keySecret } : null;
}

// The secret that signs webhook deliveries: set in the Razorpay dashboard when the webhook
// is created, and different from the API key secret.
export function webhookSecret(): string | null {
  return env.RAZORPAY_WEBHOOK_SECRET ?? null;
}

// A failure to reach Razorpay or an answer that cannot be used. The message carries a
// code only: the response body is never read into a log (it can echo what was sent).
// `rejected`: Razorpay answered with a 4xx (a wrong key, an amount it refuses): retrying
// cannot help and the student is not told the service is down. A timeout, a 5xx and a
// 429 are worth another try.
export class PaymentGatewayError extends Error {
  constructor(
    message: string,
    readonly rejected = false,
  ) {
    super(message);
  }
}

const ORDERS_URL = "https://api.razorpay.com/v1/orders";
const TIMEOUT_MS = 10_000;

// Creates an order for exactly this amount in INR. `receipt` is our own payments row id
// (36 characters; Razorpay allows 40).
export async function createRazorpayOrder(
  config: RazorpayConfig,
  order: { amountPaise: number; receipt: string },
): Promise<{ id: string }> {
  let response: Response;
  try {
    response = await fetch(ORDERS_URL, {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${config.keyId}:${config.keySecret}`).toString("base64")}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        amount: order.amountPaise,
        currency: "INR",
        receipt: order.receipt,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (e) {
    // The kind of failure (TimeoutError, ECONNRESET, ENOTFOUND...) is logged so a transient
    // one can be told from a real one; it carries no request or response content.
    const name = e instanceof Error ? e.name : "unknown";
    const code = (e as { cause?: { code?: unknown } } | null)?.cause?.code;
    throw new PaymentGatewayError(
      `razorpay unreachable: ${name}${typeof code === "string" ? ` ${code}` : ""}`,
    );
  }
  if (!response.ok) {
    throw new PaymentGatewayError(
      `razorpay status ${response.status}`,
      response.status >= 400 &&
        response.status < 500 &&
        response.status !== 429,
    );
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new PaymentGatewayError("razorpay answer unreadable");
  }
  const created = parseRazorpayOrder(body, order.amountPaise);
  if (!created) throw new PaymentGatewayError("razorpay answer not usable");
  return created;
}
