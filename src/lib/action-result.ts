// Shared result shape for server actions (section 16). Never put raw database
// errors or submitted passwords in here.
export type ActionResult<T = undefined> =
  | { ok: true; data: T }
  | {
      ok: false;
      error: string;
      // Lets a form offer a follow-up (for example resending a verification email).
      code?: string;
      // Per-field messages for forms, keyed by field name.
      fieldErrors?: Record<string, string[] | undefined>;
    };
