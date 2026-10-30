"use client";

import { useState, type FormEvent } from "react";

// React clears uncontrolled fields once a form action finishes, which would wipe
// the whole form after a failed submit. Remember what was typed and use it as
// defaultValue. Never pass password fields here.
export function useSavedFields<K extends string>(names: readonly K[]) {
  const [saved, setSaved] = useState<Partial<Record<K, string>>>({});

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    const data = new FormData(event.currentTarget);
    const next: Partial<Record<K, string>> = {};
    for (const name of names) {
      const value = data.get(name);
      if (typeof value === "string") next[name] = value;
    }
    setSaved(next);
  }

  return { saved, onSubmit };
}
