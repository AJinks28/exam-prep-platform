"use client";

import { useActionState, useId } from "react";
import { FormField } from "@/components/auth/form-field";
import { useSavedFields } from "@/components/auth/use-saved-fields";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ActionResult } from "@/lib/action-result";

export type CatalogAction = (
  prev: ActionResult | undefined,
  formData: FormData,
) => Promise<ActionResult>;

type Field = {
  name: string;
  label: string;
  defaultValue?: string;
  required?: boolean;
  hint?: string;
};

type CatalogFormProps = {
  action: CatalogAction;
  fields: readonly Field[];
  submitLabel: string;
  // Sent with the form (ids), never shown.
  hidden?: Record<string, string>;
  // One input and a button on a single row, for renaming inside a list.
  inline?: boolean;
};

// A form for the admin lists. A failed submit keeps what was typed (React would
// clear it); a successful one shows the saved value, which is empty for an "add"
// form, so it clears itself.
export function CatalogForm({
  action,
  fields,
  submitLabel,
  hidden,
  inline,
}: CatalogFormProps) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const formId = useId();
  const { saved, onSubmit } = useSavedFields(fields.map((f) => f.name));
  const failed = state && !state.ok ? state : undefined;
  const valueFor = (field: Field) =>
    failed ? saved[field.name] : field.defaultValue;

  const hiddenInputs = Object.entries(hidden ?? {}).map(([name, value]) => (
    <input key={name} type="hidden" name={name} value={value} />
  ));

  if (inline) {
    const field = fields[0];
    const errors = failed?.fieldErrors?.[field.name];
    return (
      <form
        action={formAction}
        onSubmit={onSubmit}
        noValidate
        className="space-y-1"
      >
        {hiddenInputs}
        <div className="flex gap-2">
          <Input
            name={field.name}
            aria-label={field.label}
            defaultValue={valueFor(field)}
            required={field.required ?? true}
            aria-invalid={errors?.length ? true : undefined}
            className="h-11 md:h-8"
          />
          <Button
            type="submit"
            variant="outline"
            disabled={pending}
            className="h-11 md:h-8"
          >
            {pending ? "Saving..." : submitLabel}
          </Button>
        </div>
        {errors?.length ? (
          <p className="text-destructive text-sm">{errors[0]}</p>
        ) : failed && !failed.fieldErrors ? (
          <p className="text-destructive text-sm">{failed.error}</p>
        ) : null}
        {state?.ok && !pending ? (
          <p className="text-muted-foreground text-xs" role="status">
            Saved.
          </p>
        ) : null}
      </form>
    );
  }

  return (
    <form
      action={formAction}
      onSubmit={onSubmit}
      noValidate
      className="space-y-4"
    >
      {hiddenInputs}
      {fields.map((field) => (
        <FormField
          key={field.name}
          id={`${formId}-${field.name}`}
          name={field.name}
          label={field.label}
          required={field.required ?? true}
          hint={field.hint}
          defaultValue={valueFor(field)}
          errors={failed?.fieldErrors?.[field.name]}
        />
      ))}
      {failed && !failed.fieldErrors ? (
        <Alert variant="destructive">
          <AlertDescription>{failed.error}</AlertDescription>
        </Alert>
      ) : null}
      {state?.ok && !pending ? (
        <p className="text-muted-foreground text-sm" role="status">
          Saved.
        </p>
      ) : null}
      <Button type="submit" disabled={pending} className="max-md:h-11">
        {pending ? "Saving..." : submitLabel}
      </Button>
    </form>
  );
}
