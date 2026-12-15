"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";

// Copies the student's referral code. The code is also on the page as text, so a browser
// that refuses the clipboard loses nothing: the button then says to copy it by hand.
export function CopyCodeButton({ code }: { code: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  return (
    <Button
      type="button"
      variant="outline"
      className="max-md:h-11"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(code);
          setState("copied");
        } catch {
          setState("failed");
        }
      }}
    >
      <span aria-live="polite">
        {state === "copied"
          ? "Copied"
          : state === "failed"
            ? "Select the code to copy it"
            : "Copy code"}
      </span>
    </Button>
  );
}
