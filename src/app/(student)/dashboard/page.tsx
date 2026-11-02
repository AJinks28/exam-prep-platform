import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/lib/auth/require-user";

export const metadata: Metadata = { title: "Dashboard" };

// Placeholder so the login flow and route guards can be exercised. The real
// student dashboard is W3-05. The frame (header, log out) is in the student layout.
export default async function DashboardPage() {
  const user = await requireUser();

  return (
    <div className="max-w-2xl space-y-4">
      <h1 className="text-2xl font-semibold">Hello, {user.fullName}</h1>
      <p className="text-muted-foreground text-sm">
        Your dashboard will appear here.
      </p>
      <p>
        <Link href="/practice" className="text-sm underline">
          Start practising
        </Link>
      </p>
    </div>
  );
}
