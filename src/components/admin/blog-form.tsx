"use client";

import Link from "next/link";
import {
  useId,
  useState,
  useTransition,
  type FormEvent,
  type ReactNode,
} from "react";
import type { CatalogAction } from "@/components/admin/catalog-form";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { ActionResult } from "@/lib/action-result";
import { CONNECTION_ERROR, isRedirectError } from "@/lib/client-errors";
import { BLOG_LIMITS, type blogFieldNames } from "@/lib/validation/blog";

export type BlogFormValues = Record<(typeof blogFieldNames)[number], string>;

type BlogFormProps = {
  action: CatalogAction;
  initial: BlogFormValues;
  submitLabel: string;
  // Sent with the form (the post id when editing), never shown.
  hidden?: Record<string, string>;
};

function Field({
  id,
  label,
  error,
  hint,
  children,
}: {
  id: string;
  label: ReactNode;
  error?: string;
  hint?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint ? (
        <div id={`${id}-hint`} className="text-muted-foreground text-xs">
          {hint}
        </div>
      ) : null}
      {error ? (
        <p id={`${id}-error`} className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
    </div>
  );
}

// A post's title, summary, text and status. Like the test form, the action is called directly
// inside a transition rather than through the form's action prop: React would reset the form
// afterwards (and not restore a <select>), and a request that never answers would replace
// the page with the error page instead of showing a message here.
export function BlogForm({
  action,
  initial,
  submitLabel,
  hidden,
}: BlogFormProps) {
  const [state, setState] = useState<ActionResult | undefined>();
  const [pending, startTransition] = useTransition();
  const formId = useId();

  const failed = state && !state.ok ? state : undefined;
  const error = (name: keyof BlogFormValues) =>
    failed?.fieldErrors?.[name]?.[0];
  const ids = (name: string) => `${formId}-${name}`;
  const describe = (name: keyof BlogFormValues, hint?: boolean) =>
    [
      hint ? `${ids(name)}-hint` : null,
      error(name) ? `${ids(name)}-error` : null,
    ]
      .filter(Boolean)
      .join(" ") || undefined;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(async () => {
      try {
        setState(await action(state, data));
      } catch (e) {
        // A redirect after a create is navigation, not a failure.
        if (isRedirectError(e)) throw e;
        setState({ ok: false, error: CONNECTION_ERROR });
      }
    });
  }

  return (
    <form onSubmit={onSubmit} noValidate className="max-w-3xl space-y-6">
      {Object.entries(hidden ?? {}).map(([name, v]) => (
        <input key={name} type="hidden" name={name} value={v} />
      ))}

      <Field
        id={ids("title")}
        label="Title"
        error={error("title")}
        hint="The address of the post is made from the title when it is created and does not change if you edit the title later."
      >
        <Input
          id={ids("title")}
          name="title"
          className="h-11 md:h-8"
          defaultValue={initial.title}
          maxLength={BLOG_LIMITS.title}
          aria-invalid={error("title") ? true : undefined}
          aria-describedby={describe("title", true)}
        />
      </Field>

      <Field
        id={ids("summary")}
        label="Summary"
        error={error("summary")}
        hint={`Shown on the list and the homepage. One short paragraph, at most ${BLOG_LIMITS.summary} characters.`}
      >
        <Textarea
          id={ids("summary")}
          name="summary"
          rows={3}
          defaultValue={initial.summary}
          aria-invalid={error("summary") ? true : undefined}
          aria-describedby={describe("summary", true)}
        />
      </Field>

      <Field
        id={ids("body")}
        label="Text"
        error={error("body")}
        hint={
          <>
            <p>
              Plain text. Leave a blank line between paragraphs. Start a line
              with <code>## </code> for a heading or <code>### </code> for a
              smaller one, with <code>- </code> for a bullet or <code>1. </code>{" "}
              for a numbered item. Put <code>**</code> around words to make them
              bold.
            </p>
            <p className="mt-1">
              A table is lines that start with <code>|</code>: a header row, a
              row of dashes (<code>| --- | --- |</code>), then the rows, with
              the cells separated by <code>|</code>. Links, pictures and HTML
              are not supported; they appear as typed.
            </p>
          </>
        }
      >
        <Textarea
          id={ids("body")}
          name="body"
          rows={24}
          className="font-mono md:text-sm"
          defaultValue={initial.body}
          aria-invalid={error("body") ? true : undefined}
          aria-describedby={describe("body", true)}
        />
      </Field>

      <Field
        id={ids("status")}
        label="Status"
        error={error("status")}
        hint="Only published posts are shown to visitors. A draft can be checked in the preview below the form after it is saved."
      >
        <Select
          id={ids("status")}
          name="status"
          defaultValue={initial.status}
          aria-describedby={describe("status", true)}
        >
          <option value="draft">Draft</option>
          <option value="published">Published</option>
        </Select>
      </Field>

      {failed ? (
        <Alert variant="destructive">
          <AlertDescription>{failed.error}</AlertDescription>
        </Alert>
      ) : null}
      {state?.ok && !pending ? (
        <p className="text-muted-foreground text-sm" role="status">
          Saved.
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending} className="max-md:h-11">
          {pending ? "Saving..." : submitLabel}
        </Button>
        <Link
          href="/admin/blogs"
          className="text-muted-foreground text-sm underline-offset-4 hover:underline"
        >
          Back to the list
        </Link>
      </div>
    </form>
  );
}
