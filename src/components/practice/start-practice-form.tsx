"use client";

import { useState, useTransition, type FormEvent } from "react";
import { startPractice } from "@/app/(student)/practice/actions";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { CONNECTION_ERROR, isRedirectError } from "@/lib/client-errors";
import {
  DEFAULT_QUESTION_COUNT,
  MAX_QUESTION_COUNT,
} from "@/lib/practice/rules";

type Props = {
  subjects: readonly { id: string; name: string }[];
  chapters: readonly { id: string; subjectId: string; name: string }[];
};

// Subject, chapter or neither (random), difficulty and how many questions
// (section 11.2). Submitted with startTransition so the form is not reset when
// something is refused: the choices stay as they were.
export function StartPracticeForm({ subjects, chapters }: Props) {
  const [subjectId, setSubjectId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const chaptersOfSubject = chapters.filter((c) => c.subjectId === subjectId);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setError(null);
    startTransition(async () => {
      try {
        // On success the action redirects to the session and never returns.
        const result = await startPractice(data);
        if (result && !result.ok) setError(result.error);
      } catch (e) {
        if (isRedirectError(e)) throw e;
        setError(CONNECTION_ERROR);
      }
    });
  }

  return (
    <form onSubmit={onSubmit} noValidate className="max-w-md space-y-5">
      <div className="space-y-2">
        <Label htmlFor="practice-subject">Subject</Label>
        <Select
          id="practice-subject"
          name="subjectId"
          value={subjectId}
          onChange={(event) => setSubjectId(event.target.value)}
        >
          <option value="">All subjects (random)</option>
          {subjects.map((subject) => (
            <option key={subject.id} value={subject.id}>
              {subject.name}
            </option>
          ))}
        </Select>
      </div>

      <div className="space-y-2">
        <Label htmlFor="practice-chapter">Chapter</Label>
        {/* Remounted when the subject changes so only its chapters are listed. */}
        <Select
          key={subjectId}
          id="practice-chapter"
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
        <Label htmlFor="practice-difficulty">Difficulty</Label>
        <Select id="practice-difficulty" name="difficulty" defaultValue="">
          <option value="">Any difficulty</option>
          <option value="easy">Easy</option>
          <option value="medium">Medium</option>
          <option value="hard">Hard</option>
        </Select>
      </div>

      <div className="space-y-2">
        <Label htmlFor="practice-count">Number of questions</Label>
        <Input
          id="practice-count"
          name="count"
          type="number"
          inputMode="numeric"
          min={1}
          max={MAX_QUESTION_COUNT}
          defaultValue={DEFAULT_QUESTION_COUNT}
          className="h-11 md:h-8"
        />
        <p className="text-muted-foreground text-xs">
          1 to {MAX_QUESTION_COUNT}. If fewer questions match, you get those.
        </p>
      </div>

      {error ? (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      <Button type="submit" disabled={pending} className="max-md:h-11">
        {pending ? "Starting..." : "Start practice"}
      </Button>
    </form>
  );
}
