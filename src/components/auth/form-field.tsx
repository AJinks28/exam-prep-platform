import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type FormFieldProps = {
  name: string;
  // Defaults to the name; pass one when a page holds several forms with the same field names.
  id?: string;
  label: string;
  type?: string;
  autoComplete?: string;
  inputMode?: "text" | "tel" | "email";
  defaultValue?: string;
  hint?: string;
  required?: boolean;
  errors?: string[];
};

// Labelled input with its validation message, wired for screen readers.
export function FormField({
  name,
  id: idProp,
  label,
  type = "text",
  autoComplete,
  inputMode,
  defaultValue,
  hint,
  required = true,
  errors,
}: FormFieldProps) {
  const id = idProp ?? name;
  const hasError = Boolean(errors?.length);
  const describedBy =
    [hint ? `${id}-hint` : null, hasError ? `${id}-error` : null]
      .filter(Boolean)
      .join(" ") || undefined;

  return (
    <div className="space-y-2">
      <Label htmlFor={id}>
        {label}
        {required ? null : (
          <span className="text-muted-foreground font-normal"> (optional)</span>
        )}
      </Label>
      <Input
        id={id}
        name={name}
        type={type}
        autoComplete={autoComplete}
        inputMode={inputMode}
        defaultValue={defaultValue}
        required={required}
        aria-invalid={hasError || undefined}
        aria-describedby={describedBy}
      />
      {hint ? (
        <p id={`${id}-hint`} className="text-muted-foreground text-xs">
          {hint}
        </p>
      ) : null}
      {hasError ? (
        <p id={`${id}-error`} className="text-destructive text-sm">
          {errors?.[0]}
        </p>
      ) : null}
    </div>
  );
}
