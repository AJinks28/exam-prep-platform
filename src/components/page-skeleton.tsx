import { cn } from "@/lib/utils";

function Bar({ className }: { className?: string }) {
  return <div className={cn("bg-muted animate-pulse rounded-md", className)} />;
}

// What a signed-in page shows while the server prepares it (release 2, R2-01 B): the
// click answers at once with the page's outline instead of nothing. The frame (header,
// navigation) is the layout's and stays as it is.
export function PageSkeleton() {
  return (
    <div role="status" aria-label="Loading" className="max-w-2xl space-y-6">
      <span className="sr-only">Loading…</span>
      <div className="space-y-2">
        <Bar className="h-8 w-48" />
        <Bar className="h-4 w-72 max-w-full" />
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Bar className="h-20" />
        <Bar className="h-20" />
        <Bar className="h-20" />
        <Bar className="h-20" />
      </div>
      <Bar className="h-32" />
      <Bar className="h-32" />
    </div>
  );
}
