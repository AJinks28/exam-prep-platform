// Pure rules for managing subjects and chapters (W2-02). Kept apart from the
// server actions so they can be unit tested.

// URL-safe identifier from a subject name. Accents are dropped ("Café" -> "cafe");
// a name with no Latin letters or digits gives "" and is rejected by validation.
// `max` is 60 for subjects and chapters; a blog post's longer title keeps more words (DEC-78).
export function slugify(name: string, max = 60): string {
  return name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, max)
    .replace(/-+$/g, "");
}

// The order after moving one item a step. Null when it cannot move (not in the
// list, or already first or last), so the caller has nothing to write.
export function moveId(
  ids: readonly string[],
  id: string,
  direction: "up" | "down",
): string[] | null {
  const from = ids.indexOf(id);
  if (from === -1) return null;
  const to = direction === "up" ? from - 1 : from + 1;
  if (to < 0 || to >= ids.length) return null;
  const next = [...ids];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

type Ordered = { id: string; display_order: number };

// Renumbers to 1..n in the new order and returns only the rows whose number
// changes. Renumbering (not swapping two values) also repairs ties, which two
// admins reordering at once, or rows created with the default 0, can leave.
export function orderUpdates(
  current: readonly Ordered[],
  newIds: readonly string[],
): Ordered[] {
  const before = new Map(current.map((row) => [row.id, row.display_order]));
  return newIds
    .map((id, index) => ({ id, display_order: index + 1 }))
    .filter((row) => before.get(row.id) !== row.display_order);
}

// Which unique rule a 23505 error broke, read from the constraint name in the
// message (the only place Postgres exposes it through the API). The message
// itself is never shown to the user.
export function classifyUniqueViolation(error: {
  code?: string;
  message?: string;
}): "name" | "slug" | "other" | null {
  if (error.code !== "23505") return null;
  const message = error.message ?? "";
  if (
    message.includes("subjects_name_lower_key") ||
    message.includes("chapters_subject_name_lower_key")
  ) {
    return "name";
  }
  if (message.includes("subjects_slug_key")) return "slug";
  return "other";
}
