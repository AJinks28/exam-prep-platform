import Link from "next/link";
import { BrandLogo } from "@/components/brand-logo";
import { AdminMobileNav, AdminSidebar } from "@/components/admin/admin-nav";
import { Button } from "@/components/ui/button";
import { logout } from "@/lib/auth/actions";
import { requireAdmin } from "@/lib/auth/require-user";
import { adminNavItems } from "@/lib/admin/nav";

// The layout is the first gate, but layouts do not re-run on client navigation:
// every admin page and server action calls requireAdmin() itself (section 13).
export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const user = await requireAdmin();

  return (
    <div className="flex min-h-svh flex-col">
      <a
        href="#main"
        className="bg-background sr-only rounded px-3 py-2 focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50"
      >
        Skip to content
      </a>
      <header className="bg-background/95 sticky top-0 z-40 border-b backdrop-blur">
        <div className="flex h-14 items-center gap-2 px-4">
          <AdminMobileNav items={adminNavItems} />
          <Link
            href="/admin"
            className="inline-flex items-center gap-2 text-sm font-semibold sm:text-base"
          >
            <BrandLogo />
            Admin
          </Link>
          <div className="ml-auto flex min-w-0 items-center gap-2 sm:gap-3">
            <span className="text-muted-foreground max-w-32 truncate text-sm sm:max-w-64">
              {user.fullName}
            </span>
            <form action={logout}>
              <Button
                type="submit"
                variant="outline"
                size="sm"
                className="max-md:h-11 max-md:px-3"
              >
                Log out
              </Button>
            </form>
          </div>
        </div>
      </header>
      <div className="flex flex-1">
        <AdminSidebar items={adminNavItems} />
        <main id="main" className="min-w-0 flex-1 p-4 md:p-6">
          {children}
        </main>
      </div>
    </div>
  );
}
