import Link from "next/link";
import { Button } from "@/components/ui/button";
import { brand, navLinks } from "@/content/home";

type SiteHeaderProps = {
  user: { role: "student" | "admin" } | null;
};

// Brand placeholder (text wordmark) until the client supplies a logo (OQ-11).
// Section links are hidden on small screens to keep the header to one row at
// 360 px; the sections follow each other on the page anyway.
export function SiteHeader({ user }: SiteHeaderProps) {
  return (
    <header className="bg-background/95 sticky top-0 z-40 border-b backdrop-blur">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4">
        <Link
          href="/"
          className="text-sm leading-tight font-semibold sm:text-base"
        >
          {brand.name}
        </Link>

        <nav aria-label="Main" className="hidden items-center gap-6 md:flex">
          {navLinks.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="text-muted-foreground hover:text-foreground text-sm"
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="flex shrink-0 items-center gap-2">
          {user ? (
            <Button asChild size="sm">
              <Link href={user.role === "admin" ? "/admin" : "/dashboard"}>
                {user.role === "admin" ? "Admin" : "Dashboard"}
              </Link>
            </Button>
          ) : (
            <>
              <Button asChild variant="ghost" size="sm">
                <Link href="/login">Log in</Link>
              </Button>
              <Button asChild size="sm">
                <Link href="/register">Register</Link>
              </Button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
