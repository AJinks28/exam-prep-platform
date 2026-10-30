import type { Metadata } from "next";
import { Button } from "@/components/ui/button";
import { logout } from "@/lib/auth/actions";
import { requireUser } from "@/lib/auth/require-user";

export const metadata: Metadata = { title: "Dashboard" };

// Placeholder so the login flow and route guards can be exercised. The real
// student dashboard is W3-05.
export default async function DashboardPage() {
  const user = await requireUser();

  return (
    <main className="mx-auto max-w-2xl space-y-4 p-4">
      <h1 className="text-2xl font-semibold">Hello, {user.fullName}</h1>
      <p className="text-muted-foreground text-sm">
        Your dashboard will appear here.
      </p>
      <form action={logout}>
        <Button type="submit" variant="outline">
          Log out
        </Button>
      </form>
    </main>
  );
}
