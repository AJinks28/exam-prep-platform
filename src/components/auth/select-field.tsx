import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";

type SelectFieldProps = {
  name: string;
  label: string;
  // The first, empty option: a choice the student has not made yet.
  placeholder: string;
  options: readonly string[];
  autoComplete?: string;
  defaultValue?: string;
  required?: boolean;
  errors?: string[];
};

// Labelled select with its validation message, wired for screen readers like FormField.
export function SelectField({
  name,
  label,
  placeholder,
  options,
  autoComplete,
  defaultValue,
  required = true,
  errors,
}: SelectFieldProps) {
  const hasError = Boolean(errors?.length);

  return (
    <div className="space-y-2">
      <Label htmlFor={name}>{label}</Label>
      <Select
        id={name}
        name={name}
        autoComplete={autoComplete}
        defaultValue={defaultValue ?? ""}
        required={required}
        aria-invalid={hasError || undefined}
        aria-describedby={hasError ? `${name}-error` : undefined}
      >
        <option value="">{placeholder}</option>
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </Select>
      {hasError ? (
        <p id={`${name}-error`} className="text-destructive text-sm">
          {errors?.[0]}
        </p>
      ) : null}
    </div>
  );
}
