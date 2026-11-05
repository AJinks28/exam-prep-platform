"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { Flag } from "lucide-react";
import { reportQuestion } from "@/app/(student)/reports/actions";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { CONNECTION_ERROR, isRedirectError } from "@/lib/client-errors";
import { REASON_MAX } from "@/lib/validation/reports";

type ReportButtonProps = {
  questionId: string;
  // The student already has an open report on this question.
  initialReported: boolean;
  // Lets a parent that remounts this button (a session showing one question at a
  // time) remember that the question was reported.
  onReported?: () => void;
  // In a long list, tells a screen reader which question the button is for.
  questionNumber?: number;
};

// "Report" next to Bookmark (AC-TEST-08): opens a short form for the reason. One open
// report per question: a second one is answered with a friendly "already reported".
export function ReportButton({
  questionId,
  initialReported,
  onReported,
  questionNumber,
}: ReportButtonProps) {
  const [reported, setReported] = useState(initialReported);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const fieldId = useId();
  const field = useRef<HTMLTextAreaElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const status = useRef<HTMLParagraphElement>(null);
  // Where focus goes when the form closes: back to the Report button after Cancel or
  // Escape, to the "reported" message after a report was sent. Otherwise it would
  // fall to the page, because the form that had it is gone.
  const closing = useRef<"cancel" | "sent" | null>(null);

  useEffect(() => {
    if (open) field.current?.focus();
  }, [open]);

  useEffect(() => {
    if (open) return;
    if (closing.current === "cancel") trigger.current?.focus();
    if (closing.current === "sent") status.current?.focus();
    closing.current = null;
  }, [open, reported]);

  function close(how: "cancel" | "sent") {
    closing.current = how;
    // A failed send must not greet the student with its old error when they reopen.
    setError(null);
    setOpen(false);
  }

  function send() {
    setError(null);
    startTransition(async () => {
      try {
        const result = await reportQuestion({ questionId, reason });
        if (result.ok || result.code === "already_reported") {
          setReported(true);
          close("sent");
          setReason("");
          onReported?.();
        } else {
          setError(result.fieldErrors?.reason?.[0] ?? result.error);
        }
      } catch (e) {
        if (isRedirectError(e)) throw e;
        setError(CONNECTION_ERROR);
      }
    });
  }

  if (reported) {
    return (
      <p
        ref={status}
        tabIndex={-1}
        className="text-muted-foreground inline-flex min-h-8 items-center gap-1.5 text-sm outline-none max-md:min-h-11"
      >
        <Flag aria-hidden="true" className="size-4 fill-current" />
        You reported this question
      </p>
    );
  }

  if (!open) {
    return (
      <Button
        type="button"
        variant="outline"
        size="sm"
        ref={trigger}
        onClick={() => setOpen(true)}
        aria-label={
          questionNumber === undefined
            ? undefined
            : `Report question ${questionNumber}`
        }
        className="max-md:h-11"
      >
        <Flag aria-hidden="true" />
        Report
      </Button>
    );
  }

  return (
    <form
      className="w-full max-w-lg space-y-2 rounded-lg border p-3"
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && !pending) close("cancel");
      }}
    >
      <Label htmlFor={fieldId}>What is wrong with this question?</Label>
      <Textarea
        id={fieldId}
        ref={field}
        rows={3}
        maxLength={REASON_MAX}
        value={reason}
        onChange={(event) => setReason(event.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={
          error ? `${fieldId}-count ${fieldId}-error` : `${fieldId}-count`
        }
      />
      <p id={`${fieldId}-count`} className="text-muted-foreground text-xs">
        {reason.length} of {REASON_MAX} characters
      </p>
      {error ? (
        <Alert variant="destructive" id={`${fieldId}-error`}>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button
          type="submit"
          size="sm"
          disabled={pending}
          className="max-md:h-11"
        >
          {pending ? "Sending..." : "Send report"}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={pending}
          onClick={() => close("cancel")}
          className="max-md:h-11"
        >
          Cancel
        </Button>
      </div>
    </form>
  );
}
