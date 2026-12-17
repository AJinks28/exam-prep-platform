import Link from "next/link";
import { BrandLogo } from "@/components/brand-logo";
import { clientContact } from "@/content/contact-client";
import { brand, footer } from "@/content/home";

// The client's design (R2-03): the name, then Contact (email, Instagram, About Us,
// Contact Us), then Policies, then the independence statement. The page links keep the
// pages' own names, which the tests tie to each page's title.
export function SiteFooter() {
  const pages = footer.legalLinks;
  const contactPages = pages.filter(
    (link) => link.href === "/about" || link.href === "/contact",
  );
  const policies = pages.filter(
    (link) => link.href !== "/about" && link.href !== "/contact",
  );
  const linkClass =
    "text-muted-foreground hover:text-foreground underline underline-offset-4";

  return (
    <footer className="border-t">
      <div className="mx-auto max-w-6xl px-4 py-10">
        <div className="grid gap-8 md:grid-cols-3">
          <div>
            <p className="flex items-center gap-2 font-semibold">
              <BrandLogo size={28} />
              {brand.name}
            </p>
            <p className="text-muted-foreground mt-1 text-sm">
              {brand.footerLine}
            </p>
          </div>
          <nav aria-label="Contact">
            <p className="text-sm font-semibold">Contact</p>
            <ul className="mt-3 space-y-2 text-sm">
              <li>
                <a href={`mailto:${clientContact.email}`} className={linkClass}>
                  {clientContact.email}
                </a>
              </li>
              <li>
                <a
                  href={clientContact.instagram.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={linkClass}
                >
                  Instagram: {clientContact.instagram.handle}
                </a>
              </li>
              {contactPages.map((link) => (
                <li key={link.href}>
                  <Link href={link.href} className={linkClass}>
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <nav aria-label="Legal">
            <p className="text-sm font-semibold">Policies</p>
            <ul className="mt-3 space-y-2 text-sm">
              {policies.map((link) => (
                <li key={link.href}>
                  <Link href={link.href} className={linkClass}>
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>
        <p className="text-muted-foreground mt-8 text-xs">
          &copy; {new Date().getFullYear()} {brand.name}. {brand.independence}
        </p>
      </div>
    </footer>
  );
}
