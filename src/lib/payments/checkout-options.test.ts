import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// UPI (DEC-77, item 1 of the client's revision list). The platform does not choose the
// payment methods: Razorpay's Checkout shows every method that is switched on in the
// client's Razorpay account, UPI among them, as long as the page does not restrict them.
// So the one thing the code can get wrong is to restrict them. This reads the options the
// Buy button passes to Checkout and fails if one is added that could hide a method; adding
// one is a decision for the client, not a side effect.
const source = readFileSync(
  join(process.cwd(), "src/components/subscribe/buy-button.tsx"),
  "utf8",
);
const options = source.slice(
  source.indexOf("new Checkout({"),
  source.indexOf("checkout.on("),
);

describe("the options the Buy button gives to Razorpay Checkout", () => {
  it("are found in the source (so this test reads something)", () => {
    expect(options).toContain("key: order.keyId");
    expect(options).toContain("order_id: order.orderId");
    expect(options.length).toBeGreaterThan(200);
  });

  it("do not restrict, hide or reorder the payment methods, so UPI is shown when the account has it", () => {
    // `method` limits the methods, `config` (display blocks, sequence, hide) reorders or
    // hides them, `hidden` hides the contact fields UPI intent may need.
    expect(options).not.toMatch(/\bmethod\s*:/);
    expect(options).not.toMatch(/\bconfig\s*:/);
    expect(options).not.toMatch(/\bhidden\s*:/);
    expect(options).not.toMatch(/\bupi\b/i);
    expect(options).not.toMatch(/\bblocks\b|\bsequence\b|\bhide\b/i);
  });

  it("do not carry a sensitive value: the amount and the order come from the server's answer", () => {
    expect(options).toContain("amount: order.amount");
    expect(options).toContain("currency: order.currency");
    expect(options).not.toMatch(/key_secret|KEY_SECRET/);
  });
});
