import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth/require-user";

export const metadata: Metadata = { title: "Admin" };

// Placeholder so the admin guard can be exercised. The admin shell is W2-01.
export default async function AdminPage() {
  const user = await requireAdmin();

  return (
    <main className="mx-auto max-w-2xl space-y-4 p-4">
      <h1 className="text-2xl font-semibold">Admin console</h1>
      <p className="text-muted-foreground text-sm">
        Signed in as {user.fullName}.
      </p>
    </main>
  );
}
