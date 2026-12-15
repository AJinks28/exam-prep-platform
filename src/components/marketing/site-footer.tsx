import Link from "next/link";
import { BrandLogo } from "@/components/brand-logo";
import { brand, footer } from "@/content/home";

export function SiteFooter() {
  return (
    <footer className="border-t">
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-10">
        <div>
          <p className="flex items-center gap-2 font-semibold">
            <BrandLogo size={28} />
            {brand.name}
          </p>
          <p className="text-muted-foreground mt-1 text-sm">{brand.tagline}</p>
        </div>
        <nav aria-label="Legal">
          <ul className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-2 md:grid-cols-3">
            {footer.legalLinks.map((link) => (
              <li key={link.href}>
                <Link
                  href={link.href}
                  className="text-muted-foreground hover:text-foreground"
                >
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <p className="text-muted-foreground text-xs">
          &copy; {new Date().getFullYear()} {brand.name}. All rights reserved.
        </p>
      </div>
    </footer>
  );
}
