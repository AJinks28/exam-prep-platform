"use client";

import Link from "next/link";
import {
  useEffect,
  useId,
  useState,
  useTransition,
  type FormEvent,
  type ReactNode,
} from "react";
import { previewMatchingCount } from "@/app/admin/tests/actions";
import type { CatalogAction } from "@/components/admin/catalog-form";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { ActionResult } from "@/lib/action-result";
import {
  matchFilters,
  publishBlockedMessage,
  testLimits,
  testTypeLabels,
  testTypes,
  type TestScope,
  type TestType,
} from "@/lib/admin/test-rules";
import { CONNECTION_ERROR, isRedirectError } from "@/lib/client-errors";
import type { testFieldNames } from "@/lib/validation/tests";

export type TestFormValues = Record<(typeof testFieldNames)[number], string>;

type Subject = { id: string; name: string; isActive: boolean };
type Chapter = {
  id: string;
  subjectId: string;
  name: string;
  isActive: boolean;
};

type TestFormProps = {
  action: CatalogAction;
  subjects: readonly Subject[];
  chapters: readonly Chapter[];
  initial: TestFormValues;
  submitLabel: string;
  // Sent with the form (the test id when editing), never shown.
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

type Preview =
  | { state: "incomplete" }
  | { state: "loading" }
  | { state: "error" }
  | { state: "ready"; count: number };

// A test's title, scope, duration, question count, difficulty and status, with a
// live count of the published questions that match the scope.
//
// The action is called directly inside a transition, not through the form's
// action prop: React would reset the form afterwards (and not restore a <select>),
// and a request that never answers would replace the page with the error page
// instead of showing a message here.
export function TestForm({
  action,
  subjects,
  chapters,
  initial,
  submitLabel,
  hidden,
}: TestFormProps) {
  const [state, setState] = useState<ActionResult | undefined>();
  const [pending, startTransition] = useTransition();
  const formId = useId();
  const [testType, setTestType] = useState(initial.testType);
  const [subjectId, setSubjectId] = useState(initial.subjectId);
  const [chapterId, setChapterId] = useState(initial.chapterId);
  const [difficulty, setDifficulty] = useState(initial.difficulty);
  const [questionCount, setQuestionCount] = useState(initial.questionCount);
  const [answer, setAnswer] = useState<{
    key: string;
    count: number | null;
  } | null>(null);

  const failed = state && !state.ok ? state : undefined;
  const error = (name: keyof TestFormValues) =>
    failed?.fieldErrors?.[name]?.[0];
  const ids = (name: string) => `${formId}-${name}`;
  const describe = (name: keyof TestFormValues, hint?: boolean) =>
    [
      hint ? `${ids(name)}-hint` : null,
      error(name) ? `${ids(name)}-error` : null,
    ]
      .filter(Boolean)
      .join(" ") || undefined;

  const showsSubject = testType !== "";
  const showsChapter = testType === "chapter";
  const chaptersOfSubject = chapters.filter((c) => c.subjectId === subjectId);
  const chapterDefault = chaptersOfSubject.some((c) => c.id === chapterId)
    ? chapterId
    : "";

  // The scope that is on screen. Null while it is incomplete (nothing to count).
  const scope: TestScope | null = testType
    ? {
        testType: testType as TestType,
        subjectId: subjectId || null,
        chapterId: showsChapter ? chapterDefault || null : null,
        difficulty: (difficulty || null) as TestScope["difficulty"],
      }
    : null;
  const scopeKey = scope && matchFilters(scope) ? JSON.stringify(scope) : null;

  // Ask the server for the count whenever the scope changes. The answer is stored
  // with the scope it was asked for, so a late answer to an older scope is never
  // shown as the current one.
  useEffect(() => {
    if (!scopeKey) return;
    let current = true;
    previewMatchingCount(JSON.parse(scopeKey))
      .then((result) => {
        if (!current) return;
        setAnswer({
          key: scopeKey,
          count: result.ok ? result.data.count : null,
        });
      })
      .catch(() => {
        if (current) setAnswer({ key: scopeKey, count: null });
      });
    return () => {
      current = false;
    };
  }, [scopeKey]);

  const preview: Preview = !scopeKey
    ? { state: "incomplete" }
    : answer?.key !== scopeKey
      ? { state: "loading" }
      : answer.count === null
        ? { state: "error" }
        : { state: "ready", count: answer.count };

  // Only for what the server would accept as a number ("1e2" and "5.0" are not).
  const needed = /^\d+$/.test(questionCount.trim()) ? Number(questionCount) : 0;
  const short =
    preview.state === "ready" && needed > 0
      ? publishBlockedMessage(preview.count, needed)
      : null;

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

      <Field id={ids("title")} label="Title" error={error("title")}>
        <Input
          id={ids("title")}
          name="title"
          className="h-11 md:h-8"
          defaultValue={initial.title}
          maxLength={120}
          aria-invalid={error("title") ? true : undefined}
          aria-describedby={describe("title")}
        />
      </Field>

      <Field
        id={ids("description")}
        label={
          <>
            Description{" "}
            <span className="text-muted-foreground font-normal">
              (optional)
            </span>
          </>
        }
        error={error("description")}
      >
        <Textarea
          id={ids("description")}
          name="description"
          rows={3}
          defaultValue={initial.description}
          aria-invalid={error("description") ? true : undefined}
          aria-describedby={describe("description")}
        />
      </Field>

      <div className="grid gap-6 sm:grid-cols-2">
        <Field id={ids("testType")} label="Type" error={error("testType")}>
          <Select
            id={ids("testType")}
            name="testType"
            value={testType}
            onChange={(event) => setTestType(event.target.value)}
            aria-invalid={error("testType") ? true : undefined}
            aria-describedby={describe("testType")}
          >
            <option value="">Choose a type</option>
            {testTypes.map((type: TestType) => (
              <option key={type} value={type}>
                {testTypeLabels[type]}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          id={ids("difficulty")}
          label="Difficulty"
          error={error("difficulty")}
        >
          <Select
            id={ids("difficulty")}
            name="difficulty"
            value={difficulty}
            onChange={(event) => setDifficulty(event.target.value)}
            aria-describedby={describe("difficulty")}
          >
            <option value="">Any difficulty</option>
            <option value="easy">Easy</option>
            <option value="medium">Medium</option>
            <option value="hard">Hard</option>
          </Select>
        </Field>
      </div>

      {showsSubject ? (
        <div className="grid gap-6 sm:grid-cols-2">
          <Field
            id={ids("subjectId")}
            label="Subject"
            error={error("subjectId")}
            hint={
              testType === "mock"
                ? "Leave empty for a mock test across every subject."
                : undefined
            }
          >
            <Select
              id={ids("subjectId")}
              name="subjectId"
              value={subjectId}
              onChange={(event) => setSubjectId(event.target.value)}
              aria-invalid={error("subjectId") ? true : undefined}
              aria-describedby={describe("subjectId", testType === "mock")}
            >
              <option value="">
                {testType === "mock" ? "All subjects" : "Choose a subject"}
              </option>
              {subjects.map((subject) => (
                <option key={subject.id} value={subject.id}>
                  {subject.name}
                  {subject.isActive ? "" : " (inactive)"}
                </option>
              ))}
            </Select>
          </Field>
          {showsChapter ? (
            <Field
              id={ids("chapterId")}
              label="Chapter"
              error={error("chapterId")}
            >
              {/* Remounted when the subject changes so only its chapters are listed. */}
              <Select
                key={subjectId}
                id={ids("chapterId")}
                name="chapterId"
                defaultValue={chapterDefault}
                onChange={(event) => setChapterId(event.target.value)}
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
          ) : null}
        </div>
      ) : null}

      <div className="grid gap-6 sm:grid-cols-2">
        <Field
          id={ids("durationMinutes")}
          label="Duration (minutes)"
          error={error("durationMinutes")}
          hint={`${testLimits.durationMinutes.min} to ${testLimits.durationMinutes.max}.`}
        >
          <Input
            id={ids("durationMinutes")}
            name="durationMinutes"
            inputMode="numeric"
            className="h-11 md:h-8"
            defaultValue={initial.durationMinutes}
            aria-invalid={error("durationMinutes") ? true : undefined}
            aria-describedby={describe("durationMinutes", true)}
          />
        </Field>
        <Field
          id={ids("questionCount")}
          label="Number of questions"
          error={error("questionCount")}
          hint={`${testLimits.questionCount.min} to ${testLimits.questionCount.max}.`}
        >
          <Input
            id={ids("questionCount")}
            name="questionCount"
            inputMode="numeric"
            className="h-11 md:h-8"
            value={questionCount}
            onChange={(event) => setQuestionCount(event.target.value)}
            aria-invalid={error("questionCount") ? true : undefined}
            aria-describedby={describe("questionCount", true)}
          />
        </Field>
      </div>

      <p className="rounded-lg border p-3 text-sm" role="status">
        {preview.state === "incomplete"
          ? "Choose the scope to see how many published questions match."
          : preview.state === "loading"
            ? "Counting matching questions..."
            : preview.state === "error"
              ? "Could not count the matching questions."
              : `${preview.count} published ${preview.count === 1 ? "question matches" : "questions match"} this scope.`}
        {short ? (
          <span className="text-destructive mt-1 block">{short}</span>
        ) : null}
      </p>

      <Field
        id={ids("status")}
        label="Status"
        error={error("status")}
        hint="Only published tests are shown to students. A test can be published only when enough questions match."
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
          href="/admin/tests"
          className="text-muted-foreground text-sm underline-offset-4 hover:underline"
        >
          Back to the list
        </Link>
      </div>
    </form>
  );
}
