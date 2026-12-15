"use client";

import Link from "next/link";
import { useState, useTransition, type FormEvent } from "react";
import { startOwnTest } from "@/app/(student)/tests/actions";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { CONNECTION_ERROR, isRedirectError } from "@/lib/client-errors";

type Props = {
  subjects: readonly { id: string; name: string }[];
  chapters: readonly { id: string; subjectId: string; name: string }[];
  // False once the daily limit is reached: the choices stay, the button does not.
  canMake: boolean;
};

// A student's own test (DEC-82): a subject, a chapter or neither, and a difficulty.
// The action makes the test and starts it (it redirects to the attempt); only a
// refusal stays on this page. Submitted with startTransition so the choices are kept
// when something is refused, and in try/catch so a request that never answers is a
// message and not the error page.
export function OwnTestForm({ subjects, chapters, canMake }: Props) {
  const [subjectId, setSubjectId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [inProgress, setInProgress] = useState(false);
  const [pending, startTransition] = useTransition();
  const chaptersOfSubject = chapters.filter((c) => c.subjectId === subjectId);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setError(null);
    setInProgress(false);
    startTransition(async () => {
      try {
        const result = await startOwnTest(data);
        if (result && !result.ok) {
          setError(result.error);
          setInProgress(result.code === "in_progress");
        }
      } catch (e) {
        if (isRedirectError(e)) throw e;
        setError(CONNECTION_ERROR);
      }
    });
  }

  return (
    <form onSubmit={onSubmit} noValidate className="max-w-md space-y-5">
      <div className="space-y-2">
        <Label htmlFor="own-test-subject">Subject</Label>
        <Select
          id="own-test-subject"
          name="subjectId"
          value={subjectId}
          onChange={(event) => setSubjectId(event.target.value)}
        >
          <option value="">All subjects</option>
          {subjects.map((subject) => (
            <option key={subject.id} value={subject.id}>
              {subject.name}
            </option>
          ))}
        </Select>
      </div>

      <div className="space-y-2">
        <Label htmlFor="own-test-chapter">Chapter</Label>
        {/* Remounted when the subject changes so only its chapters are listed. */}
        <Select
          key={subjectId}
          id="own-test-chapter"
          name="chapterId"
          defaultValue=""
          disabled={subjectId === ""}
        >
          <option value="">
            {subjectId === "" ? "Choose a subject first" : "All chapters"}
          </option>
          {chaptersOfSubject.map((chapter) => (
            <option key={chapter.id} value={chapter.id}>
              {chapter.name}
            </option>
          ))}
        </Select>
      </div>

      <div className="space-y-2">
        <Label htmlFor="own-test-difficulty">Difficulty</Label>
        <Select id="own-test-difficulty" name="difficulty" defaultValue="">
          <option value="">Any difficulty</option>
          <option value="easy">Easy</option>
          <option value="medium">Medium</option>
          <option value="hard">Hard</option>
        </Select>
      </div>

      {error ? (
        <Alert variant="destructive">
          <AlertDescription>
            {error}
            {inProgress ? (
              <>
                {" "}
                <Link href="/tests" className="underline">
                  Go to your test
                </Link>
                .
              </>
            ) : null}
          </AlertDescription>
        </Alert>
      ) : null}

      <Button
        type="submit"
        disabled={pending || !canMake}
        className="max-md:h-11"
      >
        {pending ? "Starting..." : "Make the test and start it"}
      </Button>
    </form>
  );
}
