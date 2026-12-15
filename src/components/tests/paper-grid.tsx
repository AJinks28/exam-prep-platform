import Link from "next/link";

// The previous year papers as square tiles (the owner, 2026-12-16, DEC-86): the paper's
// name, and "Start" when the pointer is over the tile or the keyboard is on it. The whole
// tile is the link to the paper's own page, where its length, time and marks are and
// where the clock is started. On a touch screen there is no hovering, so "Start" is
// always shown there.
export function PaperGrid({
  papers,
}: {
  papers: readonly { id: string; title: string }[];
}) {
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
      {papers.map((paper) => (
        <li key={paper.id} className="min-w-0">
          <Link
            href={`/tests/${paper.id}`}
            className="group/tile bg-card hover:border-primary focus-visible:border-primary focus-visible:ring-ring/50 flex aspect-square flex-col items-center justify-center gap-3 rounded-xl border p-3 text-center transition-colors outline-none focus-visible:ring-3"
          >
            <span className="font-heading text-lg leading-tight font-semibold break-words sm:text-xl">
              {paper.title}
            </span>
            <span
              aria-hidden="true"
              className="bg-primary text-primary-foreground rounded-md px-3 py-1 text-sm font-medium opacity-0 transition-opacity group-hover/tile:opacity-100 group-focus-visible/tile:opacity-100 [@media(hover:none)]:opacity-100"
            >
              Start
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
