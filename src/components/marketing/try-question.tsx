"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

type TryQuestionProps = {
  label: string;
  subject: string;
  stem: string;
  options: readonly string[];
  correctIndex: number;
  prompt: string;
  correct: string;
  incorrect: string;
  explanation: string;
  again: string;
};

const LETTERS = ["A", "B", "C", "D", "E", "F"];

// The homepage's sample question (the client's design, R2-03). Its text is written in
// the page's content, not read from the question bank: a visitor reads nothing from the
// database. A choice shows right or wrong and the explanation; "Try again" clears it.
export function TryQuestion(props: TryQuestionProps) {
  const [chosen, setChosen] = useState<number | null>(null);
  const answered = chosen !== null;
  const right = chosen === props.correctIndex;

  return (
    <section
      aria-labelledby="try-question-stem"
      className="bg-brand-green rounded-2xl p-6 text-white shadow-sm sm:p-8"
    >
      <div className="flex items-center justify-between gap-4 text-sm">
        <p className="text-brand-amber font-semibold">{props.label}</p>
        <p className="text-white/80">{props.subject}</p>
      </div>
      <p
        id="try-question-stem"
        className="font-heading mt-4 text-lg leading-snug font-semibold break-words sm:text-xl"
      >
        {props.stem}
      </p>
      <ul className="mt-5 space-y-3">
        {props.options.map((option, index) => {
          const isCorrect = index === props.correctIndex;
          const isChosen = index === chosen;
          return (
            <li key={option}>
              <button
                type="button"
                disabled={answered}
                aria-pressed={isChosen}
                onClick={() => setChosen(index)}
                className={cn(
                  "flex min-h-11 w-full items-center gap-3 rounded-lg border px-4 py-2.5 text-left transition-colors",
                  "border-white/30 bg-white/5 enabled:hover:bg-white/15",
                  "focus-visible:ring-brand-amber focus-visible:ring-2 focus-visible:outline-none",
                  answered && isCorrect && "border-brand-amber bg-white/20",
                  answered &&
                    isChosen &&
                    !isCorrect &&
                    "border-red-300 bg-red-500/20",
                  answered && !isChosen && !isCorrect && "opacity-70",
                )}
              >
                <span className="font-semibold">{LETTERS[index]}</span>
                <span className="break-words">{option}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <div aria-live="polite" className="mt-5 text-sm">
        {answered ? (
          <div className="space-y-2">
            <p className="font-semibold">
              {right ? props.correct : props.incorrect}
            </p>
            <p className="text-white/90">{props.explanation}</p>
            <button
              type="button"
              onClick={() => setChosen(null)}
              className="text-brand-amber min-h-11 font-semibold underline underline-offset-4"
            >
              {props.again}
            </button>
          </div>
        ) : (
          <p className="text-white/90">{props.prompt}</p>
        )}
      </div>
    </section>
  );
}
