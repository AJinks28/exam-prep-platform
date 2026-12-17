import Link from "next/link";
import { BrandLogo } from "@/components/brand-logo";
import { MobileNav } from "@/components/marketing/mobile-nav";
import { Button } from "@/components/ui/button";
import { brand, navLinks } from "@/content/home";

type SiteHeaderProps = {
  user: { role: "student" | "admin" } | null;
};

// The client's logo and the name (DEC-86).
// On screens under 768 px the section links move into a menu button, which keeps the
// header to one row at 360 px.
export function SiteHeader({ user }: SiteHeaderProps) {
  return (
    <header className="bg-background/95 sticky top-0 z-40 border-b backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-4 sm:gap-4 md:px-6">
        {/* The name gives way before the buttons do: at 320 px the logo, the name and
            the three buttons are wider than the screen, so the name is cut short there
            and never pushes the page sideways. */}
        <Link
          href="/"
          className="inline-flex min-w-0 items-center gap-2.5 text-base leading-tight font-semibold sm:text-xl"
        >
          <BrandLogo size={40} className="size-8 sm:size-10" />
          <span className="truncate">{brand.name}</span>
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

        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          <MobileNav links={navLinks} />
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
                <Link href="/register">Start free</Link>
              </Button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
