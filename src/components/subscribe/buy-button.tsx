"use client";

import Link from "next/link";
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
  | { kind: "signed-out"; paymentId: string }
  | { kind: "done"; endsAt: string }
  // paymentId: set when money may have been taken (the page then points to /contact, OQ-23).
  | { kind: "error"; message: string; paymentId?: string };

const START_FAILED = "We could not start the payment. Please try again.";
const CONFIRM_FAILED =
  "We received your payment but could not confirm it yet. Press Try again.";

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
  const buyButton = useRef<HTMLButtonElement>(null);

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
        // Signed out (or this device was replaced) after paying. The signature is only
        // in this page, so the plan cannot be confirmed from here: show the payment id
        // before the page sends the student to log in, and do not refresh by itself
        // (that would replace this message with the login page).
        paid.current = null;
        setState({
          kind: "signed-out",
          paymentId: result.razorpay_payment_id,
        });
        return;
      }
      // 400, 404, 409: the server refused this payment. Repeating cannot help.
      if (response.status < 500) {
        paid.current = null;
        setState({
          kind: "error",
          message: errorText(data, "The payment could not be confirmed."),
          paymentId: result.razorpay_payment_id,
        });
        return;
      }
      setState({
        kind: "confirm-failed",
        message: `${errorText(data, CONFIRM_FAILED)} Payment id: ${result.razorpay_payment_id}.`,
      });
    } catch {
      setState({
        kind: "confirm-failed",
        message: `${CONFIRM_FAILED} Payment id: ${result.razorpay_payment_id}.`,
      });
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
        // Closing Checkout leaves the order unpaid and the student where they were. Only
        // while Checkout is still the thing being waited for: a dismissal that arrives
        // after a payment must not undo "activating" and re-enable Buy.
        modal: {
          ondismiss: () =>
            setState((now) => (now.kind === "paying" ? { kind: "idle" } : now)),
        },
      });
      // Checkout stays open for another try after a failed attempt, so this only says what
      // happened; closing it clears the message.
      checkout.on("payment.failed", () => {
        setState((now) =>
          now.kind === "paying"
            ? {
                kind: "error",
                message: "The payment did not go through. Please try again.",
              }
            : now,
        );
      });
      setState({ kind: "paying" });
      checkout.open();
    } catch {
      setState({ kind: "error", message: START_FAILED });
    }
  }

  const blocked =
    state.kind === "starting" ||
    state.kind === "paying" ||
    state.kind === "activating" ||
    state.kind === "confirm-failed" ||
    state.kind === "signed-out";

  return (
    <div className="space-y-2">
      <Button
        ref={buyButton}
        onClick={() => {
          if (!blocked) void start();
        }}
        // aria-disabled, not disabled: a disabled button drops keyboard focus.
        aria-disabled={blocked}
        aria-label={`Buy ${planName}`}
        className="w-full max-md:h-11 aria-disabled:pointer-events-none aria-disabled:opacity-50"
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
          {state.paymentId ? (
            <>
              {" "}
              If money was taken, keep this payment id and{" "}
              <Link href="/contact" className="underline">
                contact us
              </Link>
              : {state.paymentId}.
            </>
          ) : null}
        </p>
      ) : null}
      {state.kind === "signed-out" ? (
        <div className="space-y-2">
          <p role="alert" className="text-destructive text-sm">
            You were signed out before your payment could be confirmed. Your
            payment was received. Log in again, and if your plan is not active
            then, keep this payment id and{" "}
            <Link href="/contact" className="underline">
              contact us
            </Link>
            : {state.paymentId}.
          </p>
          <Button
            variant="outline"
            className="w-full max-md:h-11"
            onClick={() => router.refresh()}
          >
            Log in again
          </Button>
        </div>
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
              // The button being pressed is about to leave: keep focus on the page.
              buyButton.current?.focus();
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
