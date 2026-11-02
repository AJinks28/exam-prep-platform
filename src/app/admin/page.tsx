import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth/require-user";

export const metadata: Metadata = { title: "Admin" };

// Placeholder overview: links are added as each admin page lands, and the real
// figures come with W4-06. The shell around it is in layout.tsx.
export default async function AdminPage() {
  await requireAdmin();

  return (
    <div className="max-w-2xl space-y-4">
      <h1 className="text-2xl font-semibold">Admin console</h1>
      <p className="text-muted-foreground text-sm">
        Subjects, questions and the other tools will appear in the menu as they
        are built.
      </p>
    </div>
  );
}
