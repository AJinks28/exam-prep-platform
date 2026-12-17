import { PageSkeleton } from "@/components/page-skeleton";

// Shown inside the layout while this page loads (release 2, R2-01 B). Only on pages that
// cannot be "not found": a loading screen sends the frame with status 200 at once, so a
// page under it that calls notFound() could no longer answer 404 (an [id] page is never
// under one; a list page with [id] pages beside it sits in a route group for this).
export default function Loading() {
  return <PageSkeleton />;
}
