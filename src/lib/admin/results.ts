import { z } from "zod";
import type { ActionResult } from "@/lib/action-result";

// Shared by the admin and student server actions.
export type Result = ActionResult;
export const done: Result = { ok: true, data: undefined };
export const GENERIC_ERROR = "Something went wrong. Please try again.";
export const INVALID_FIELDS = "Please fix the highlighted fields.";

export function invalid(error: z.ZodError): ActionResult<never> {
  return {
    ok: false,
    error: INVALID_FIELDS,
    fieldErrors: z.flattenError(error).fieldErrors,
  };
}

// Log only the code: messages can contain what the admin typed.
export function fail(
  action: string,
  error: { code?: string },
): ActionResult<never> {
  console.error(`[action:${action}]`, error.code ?? "unknown");
  return { ok: false, error: GENERIC_ERROR };
}
