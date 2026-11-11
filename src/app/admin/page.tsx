import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/lib/auth/require-user";

export const metadata: Metadata = { title: "Admin" };

// Placeholder overview: links are added as each admin page lands, and the real
// figures come with W4-06. The shell around it is in layout.tsx.
export default async function AdminPage() {
  await requireAdmin();

  return (
    <div className="max-w-2xl space-y-4">
      <h1 className="text-2xl font-semibold">Admin console</h1>
      <ul className="space-y-1 text-sm">
        <li>
          <Link href="/admin/subjects" className="underline">
            Subjects and chapters
          </Link>
        </li>
        <li>
          <Link href="/admin/questions" className="underline">
            Questions
          </Link>
        </li>
        <li>
          <Link href="/admin/tests" className="underline">
            Tests
          </Link>
        </li>
        <li>
          <Link href="/admin/reports" className="underline">
            Reported questions
          </Link>
        </li>
      </ul>
      <p className="text-muted-foreground text-sm">
        The other tools will appear here and in the menu as they are built.
      </p>
    </div>
  );
}
