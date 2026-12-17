"use client";

import { useState, useTransition, type FormEvent } from "react";
import { startPractice } from "@/app/(student)/practice/actions";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { CONNECTION_ERROR, isRedirectError } from "@/lib/client-errors";

type Props = {
  subjects: readonly { id: string; name: string }[];
  chapters: readonly { id: string; subjectId: string; name: string }[];
  // Free practice (DEC-87): a student without a plan practises one free chapter, so a
  // chapter must be chosen and "All chapters" is not offered...
  requireChapter?: boolean;
  // ...except for a subject whose chapters are all free (migration 34, release 2 D8),
  // which can be practised whole.
  wholeSubjectIds?: readonly string[];
};

// A subject, a chapter of it or all its chapters, and a difficulty (section 11.2,
// DEC-84): the session is every question that matches, in a random order. Submitted with startTransition so the form is not reset when
// something is refused: the choices stay as they were.
export function StartPracticeForm({
  subjects,
  chapters,
  requireChapter = false,
  wholeSubjectIds = [],
}: Props) {
  const [subjectId, setSubjectId] = useState("");
  const [chapterId, setChapterId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const chaptersOfSubject = chapters.filter((c) => c.subjectId === subjectId);
  const chapterRequired =
    requireChapter && !wholeSubjectIds.includes(subjectId);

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
          onChange={(event) => {
            setSubjectId(event.target.value);
            setChapterId("");
          }}
        >
          <option value="">Choose a subject</option>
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
          value={chapterId}
          onChange={(event) => setChapterId(event.target.value)}
          disabled={subjectId === ""}
        >
          <option value="">
            {subjectId === ""
              ? "Choose a subject first"
              : chapterRequired
                ? "Choose a chapter"
                : "All chapters"}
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

      <p className="text-muted-foreground text-xs">
        You get every question of the subject or chapter you choose, in a random
        order. You can finish the session whenever you like.
      </p>

      {error ? (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      <Button
        type="submit"
        disabled={
          pending || subjectId === "" || (chapterRequired && chapterId === "")
        }
        className="max-md:h-11"
      >
        {pending ? "Starting..." : "Start practice"}
      </Button>
    </form>
  );
}
