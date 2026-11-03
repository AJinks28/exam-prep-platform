"use client";

import { useActionState } from "react";
import type { CatalogAction } from "@/components/admin/catalog-form";
import { Button } from "@/components/ui/button";

type RowActionProps = {
  action: CatalogAction;
  // Hidden inputs (ids and the value to apply).
  fields: Record<string, string>;
  label: string;
  // What a screen reader hears, for example "Move Physics up".
  ariaLabel?: string;
  variant?: "outline" | "ghost" | "destructive";
  // Asks before running (deleting).
  confirm?: string;
  disabled?: boolean;
};

// A one-button form for list rows: move, activate, delete. A refusal shows under
// the button instead of failing silently.
export function RowAction({
  action,
  fields,
  label,
  ariaLabel,
  variant = "outline",
  confirm,
  disabled,
}: RowActionProps) {
  const [state, formAction, pending] = useActionState(action, undefined);

  return (
    <form
      action={formAction}
      onSubmit={(event) => {
        if (confirm && !window.confirm(confirm)) event.preventDefault();
      }}
      className="space-y-1"
    >
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <Button
        type="submit"
        variant={variant}
        disabled={disabled || pending}
        aria-label={ariaLabel}
        className="h-11 md:h-8"
      >
        {label}
      </Button>
      {state && !state.ok ? (
        <p className="text-destructive max-w-64 text-sm" role="alert">
          {state.error}
        </p>
      ) : null}
    </form>
  );
}
