"use client";

import { Button } from "@/components/ui/button";

// Shown inside the admin shell (the menu stays) when a page of the console cannot render,
// for example when the database is slow or down while the overview adds up its figures.
// Deliberately shows no details. retry() refetches the page's server data; reset() would
// only re-render what failed.
export default function AdminError({ retry }: { retry: () => void }) {
  return (
    <div className="max-w-xl space-y-3 rounded-lg border p-4">
      <h1 className="text-lg font-semibold">Something went wrong</h1>
      <p className="text-sm">
        This page could not be loaded. This is usually temporary.
      </p>
      <Button onClick={() => retry()} className="max-md:h-11">
        Try again
      </Button>
    </div>
  );
}
