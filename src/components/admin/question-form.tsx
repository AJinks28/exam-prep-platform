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
import {
  optionKeys,
  questionFieldNames,
  type OptionKey,
} from "@/lib/validation/questions";

export type QuestionFormValues = Record<
  (typeof questionFieldNames)[number],
  string
>;

type Subject = { id: string; name: string; isActive: boolean };
type Chapter = {
  id: string;
  subjectId: string;
  name: string;
  isActive: boolean;
};

type QuestionFormProps = {
  action: CatalogAction;
  subjects: readonly Subject[];
  chapters: readonly Chapter[];
  initial: QuestionFormValues;
  submitLabel: string;
  // Sent with the form (the question id when editing), never shown.
  hidden?: Record<string, string>;
  // A question of a previous year paper (DEC-81): it has no difficulty, so the field
  // is replaced by a line that says so and the form sends it empty.
  paper?: boolean;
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
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint ? (
        <p id={`${id}-hint`} className="text-muted-foreground text-xs">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
    </div>
  );
}

// Subject, chapter, question, 2 to 5 options with one marked correct, explanation,
// difficulty and status. Plain text only (DEC-42).
//
// The form is submitted by calling the action inside a transition instead of
// through the form's action prop. React resets a form after its action finishes,
// and it does not bring back the choice in a <select>, so a failed save would have
// lost the subject and chapter. Submitted this way nothing is reset: every field
// keeps what was typed, after a failure and after a successful edit. The call is in
// try/catch because a request that never answers would otherwise replace the page
// with the error page (useActionState's dispatch does not catch it).
export function QuestionForm({
  action,
  subjects,
  chapters,
  initial,
  submitLabel,
  hidden,
  paper = false,
}: QuestionFormProps) {
  const [state, setState] = useState<ActionResult | undefined>();
  const [pending, startTransition] = useTransition();
  const formId = useId();
  const [subjectId, setSubjectId] = useState(initial.subjectId);

  const failed = state && !state.ok ? state : undefined;
  const value = (name: keyof QuestionFormValues) => initial[name];
  const error = (name: keyof QuestionFormValues) =>
    failed?.fieldErrors?.[name]?.[0];
  const ids = (name: string) => `${formId}-${name}`;
  const describe = (name: keyof QuestionFormValues, hint?: boolean) =>
    [
      hint ? `${ids(name)}-hint` : null,
      error(name) ? `${ids(name)}-error` : null,
    ]
      .filter(Boolean)
      .join(" ") || undefined;

  const chaptersOfSubject = chapters.filter((c) => c.subjectId === subjectId);
  const chosenChapter = value("chapterId");
  const chapterDefault = chaptersOfSubject.some((c) => c.id === chosenChapter)
    ? chosenChapter
    : "";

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
    <form onSubmit={onSubmit} noValidate className="max-w-2xl space-y-6">
      {Object.entries(hidden ?? {}).map(([name, v]) => (
        <input key={name} type="hidden" name={name} value={v} />
      ))}

      <div className="grid gap-6 sm:grid-cols-2">
        <Field id={ids("subjectId")} label="Subject" error={error("subjectId")}>
          <Select
            id={ids("subjectId")}
            name="subjectId"
            value={subjectId}
            onChange={(event) => setSubjectId(event.target.value)}
            aria-invalid={error("subjectId") ? true : undefined}
            aria-describedby={describe("subjectId")}
          >
            <option value="">Choose a subject</option>
            {subjects.map((subject) => (
              <option key={subject.id} value={subject.id}>
                {subject.name}
                {subject.isActive ? "" : " (inactive)"}
              </option>
            ))}
          </Select>
        </Field>
        <Field id={ids("chapterId")} label="Chapter" error={error("chapterId")}>
          {/* Remounted when the subject changes so only its chapters are listed. */}
          <Select
            key={subjectId}
            id={ids("chapterId")}
            name="chapterId"
            defaultValue={chapterDefault}
            aria-invalid={error("chapterId") ? true : undefined}
            aria-describedby={describe("chapterId")}
          >
            <option value="">
              {subjectId ? "Choose a chapter" : "Choose a subject first"}
            </option>
            {chaptersOfSubject.map((chapter) => (
              <option key={chapter.id} value={chapter.id}>
                {chapter.name}
                {chapter.isActive ? "" : " (inactive)"}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <Field id={ids("stem")} label="Question" error={error("stem")}>
        <Textarea
          id={ids("stem")}
          name="stem"
          rows={4}
          defaultValue={value("stem")}
          aria-invalid={error("stem") ? true : undefined}
          aria-describedby={describe("stem")}
        />
      </Field>

      <fieldset className="space-y-4">
        <legend className="text-sm font-medium">Options</legend>
        <p className="text-muted-foreground text-xs">
          Two to five options. Choose the one correct answer.
        </p>
        {optionKeys.map((key: OptionKey) => {
          const name = `option${key}` as keyof QuestionFormValues;
          const required = key === "A" || key === "B";
          return (
            <Field
              key={key}
              id={ids(name)}
              label={
                <>
                  Option {key}
                  {required ? null : (
                    <span className="text-muted-foreground font-normal">
                      {" "}
                      (optional)
                    </span>
                  )}
                </>
              }
              error={error(name)}
            >
              <div className="flex items-center gap-3">
                <Input
                  id={ids(name)}
                  name={name}
                  className="h-11 md:h-8"
                  defaultValue={value(name)}
                  aria-invalid={error(name) ? true : undefined}
                  aria-describedby={describe(name)}
                />
                <label className="flex min-h-11 shrink-0 items-center gap-2 text-sm">
                  <input
                    type="radio"
                    name="correct"
                    value={key}
                    defaultChecked={value("correct") === key}
                    aria-label={`Option ${key} is the correct answer`}
                    className="size-4"
                  />
                  Correct
                </label>
              </div>
            </Field>
          );
        })}
        {error("correct") ? (
          <p className="text-destructive text-sm" role="alert">
            {error("correct")}
          </p>
        ) : null}
      </fieldset>

      <Field
        id={ids("explanation")}
        label="Explanation"
        error={error("explanation")}
        hint="Shown to students after they answer."
      >
        <Textarea
          id={ids("explanation")}
          name="explanation"
          rows={4}
          defaultValue={value("explanation")}
          aria-invalid={error("explanation") ? true : undefined}
          aria-describedby={describe("explanation", true)}
        />
      </Field>

      <div className="grid gap-6 sm:grid-cols-2">
        {paper ? (
          <div className="space-y-2 text-sm">
            <input type="hidden" name="difficulty" value="" />
            <p className="font-medium">Difficulty</p>
            <p className="text-muted-foreground">
              A question of a previous year paper has no difficulty.
            </p>
          </div>
        ) : (
          <Field
            id={ids("difficulty")}
            label="Difficulty"
            error={error("difficulty")}
          >
            <Select
              id={ids("difficulty")}
              name="difficulty"
              defaultValue={value("difficulty")}
              aria-describedby={describe("difficulty")}
            >
              <option value="easy">Easy</option>
              <option value="medium">Medium</option>
              <option value="hard">Hard</option>
            </Select>
          </Field>
        )}
        <Field
          id={ids("status")}
          label="Status"
          error={error("status")}
          hint="Only published questions are shown to students."
        >
          <Select
            id={ids("status")}
            name="status"
            defaultValue={value("status")}
            aria-describedby={describe("status", true)}
          >
            <option value="draft">Draft</option>
            <option value="published">Published</option>
          </Select>
        </Field>
      </div>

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
          href="/admin/questions"
          className="text-muted-foreground text-sm underline-offset-4 hover:underline"
        >
          Back to the list
        </Link>
      </div>
    </form>
  );
}
