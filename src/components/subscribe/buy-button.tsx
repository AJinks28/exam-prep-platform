"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { brand } from "@/content/home";
import { formatDateIst } from "@/lib/format";

// Razorpay's own Checkout script, loaded on the plans page only (DEC-56). It opens in
// a frame from Razorpay's domain: card and UPI details never reach this site.
const CHECKOUT_SRC = "https://checkout.razorpay.com/v1/checkout.js";

type CheckoutResult = {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
};

type CheckoutOptions = {
  key: string;
  order_id: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  handler: (result: CheckoutResult) => void;
  modal: { ondismiss: () => void };
};

type CheckoutInstance = {
  open: () => void;
  on: (event: "payment.failed", callback: () => void) => void;
};

declare global {
  interface Window {
    Razorpay?: new (options: CheckoutOptions) => CheckoutInstance;
  }
}

let checkoutLoading: Promise<void> | null = null;

function loadCheckout(): Promise<void> {
  if (window.Razorpay) return Promise.resolve();
  checkoutLoading ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = CHECKOUT_SRC;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      checkoutLoading = null; // a later click may try again
      reject(new Error("checkout script failed to load"));
    };
    document.head.appendChild(script);
  });
  return checkoutLoading;
}

type State =
  | { kind: "idle" }
  | { kind: "starting" }
  | { kind: "paying" }
  | { kind: "activating" }
  | { kind: "confirm-failed"; message: string }
  | { kind: "done"; endsAt: string }
  | { kind: "error"; message: string };

const START_FAILED = "We could not start the payment. Please try again.";
const CONFIRM_FAILED =
  "We received your payment but could not confirm it yet. Your money is safe: press Try again.";

async function postJson(url: string, body: unknown) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  let data: unknown = null;
  try {
    data = await response.json();
  } catch {
    // An answer that is not JSON is handled by the status below.
  }
  return { response, data };
}

function errorText(data: unknown, fallback: string): string {
  if (typeof data === "object" && data !== null && "error" in data) {
    const { error } = data as { error: unknown };
    if (typeof error === "string") return error;
  }
  return fallback;
}

// The Buy button of one plan (W4-02). It asks the server for an order (the server reads
// the price; only the plan id is sent), opens Checkout, and hands what Checkout returns
// to the verify route. A student who closes Checkout changes nothing (AC-PAY-06). If
// the confirmation does not get through after paying, "Try again" repeats it: the
// server treats a repeat as the same purchase, never as a second one.
export function BuyButton({
  planId,
  planName,
}: {
  planId: string;
  planName: string;
}) {
  const router = useRouter();
  const [state, setState] = useState<State>({ kind: "idle" });
  // What Checkout returned, kept so a failed confirmation can be repeated.
  const paid = useRef<CheckoutResult | null>(null);

  // Start loading Checkout when the page opens, so the first click is quick. A failure
  // here is not shown: the click tries again and shows its own message.
  useEffect(() => {
    loadCheckout().catch(() => undefined);
  }, []);

  async function confirm(result: CheckoutResult) {
    paid.current = result;
    setState({ kind: "activating" });
    try {
      const { response, data } = await postJson("/api/payments/verify", result);
      if (response.ok) {
        const endsAt =
          typeof data === "object" && data !== null && "endsAt" in data
            ? String((data as { endsAt: unknown }).endsAt)
            : "";
        paid.current = null;
        setState({ kind: "done", endsAt });
        router.refresh();
        return;
      }
      if (response.status === 401) {
        // Not signed in any more (or this device was replaced): the page deals with it.
        router.refresh();
        return;
      }
      // 400, 404, 409: the server refused this payment. Repeating cannot help.
      if (response.status < 500) {
        paid.current = null;
        setState({
          kind: "error",
          message: `${errorText(data, "The payment could not be confirmed.")} If money was taken, contact support with your payment id: ${result.razorpay_payment_id}.`,
        });
        return;
      }
      setState({
        kind: "confirm-failed",
        message: errorText(data, CONFIRM_FAILED),
      });
    } catch {
      setState({ kind: "confirm-failed", message: CONFIRM_FAILED });
    }
  }

  async function start() {
    setState({ kind: "starting" });
    try {
      await loadCheckout();
      const { response, data } = await postJson("/api/payments/create-order", {
        planId,
      });
      if (response.status === 401) {
        // Not signed in any more (or this device was replaced): the page deals with it.
        router.refresh();
        return;
      }
      if (!response.ok || typeof data !== "object" || data === null) {
        setState({ kind: "error", message: errorText(data, START_FAILED) });
        return;
      }
      const order = data as {
        orderId: string;
        amount: number;
        currency: string;
        keyId: string;
        planName: string;
      };
      const Checkout = window.Razorpay;
      if (!Checkout) throw new Error("checkout missing");
      const checkout = new Checkout({
        key: order.keyId,
        order_id: order.orderId,
        amount: order.amount,
        currency: order.currency,
        name: brand.name,
        description: order.planName,
        handler: (result) => {
          void confirm(result);
        },
        // Closing Checkout leaves the order unpaid and the student where they were.
        modal: { ondismiss: () => setState({ kind: "idle" }) },
      });
      checkout.on("payment.failed", () => {
        setState({
          kind: "error",
          message: "The payment did not go through. You have not been charged.",
        });
      });
      setState({ kind: "paying" });
      checkout.open();
    } catch {
      setState({ kind: "error", message: START_FAILED });
    }
  }

  const busy =
    state.kind === "starting" ||
    state.kind === "paying" ||
    state.kind === "activating";

  return (
    <div className="space-y-2">
      <Button
        onClick={() => void start()}
        disabled={busy || state.kind === "confirm-failed"}
        aria-label={`Buy ${planName}`}
        className="w-full max-md:h-11"
      >
        {state.kind === "starting"
          ? "Starting..."
          : state.kind === "activating"
            ? "Activating..."
            : "Buy"}
      </Button>
      {state.kind === "activating" ? (
        <p role="status" className="text-sm">
          Payment received, activating your plan...
        </p>
      ) : null}
      {state.kind === "done" ? (
        <p role="status" className="text-sm font-medium">
          Payment received.{" "}
          {state.endsAt
            ? `Your plan is active until ${formatDateIst(state.endsAt)}.`
            : "Your plan is active."}
        </p>
      ) : null}
      {state.kind === "error" ? (
        <p role="alert" className="text-destructive text-sm">
          {state.message}
        </p>
      ) : null}
      {state.kind === "confirm-failed" ? (
        <div className="space-y-2">
          <p role="alert" className="text-destructive text-sm">
            {state.message}
          </p>
          <Button
            variant="outline"
            className="w-full max-md:h-11"
            onClick={() => {
              if (paid.current) void confirm(paid.current);
            }}
          >
            Try again
          </Button>
        </div>
      ) : null}
    </div>
  );
}
