"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Menu, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { isActiveAdminPath, type AdminNavItem } from "@/lib/admin/nav";
import { cn } from "@/lib/utils";

type NavProps = { items: readonly AdminNavItem[] };

function NavLinks({
  items,
  onNavigate,
}: NavProps & { onNavigate?: () => void }) {
  const pathname = usePathname();

  return (
    <ul className="space-y-1">
      {items.map((item) => {
        const active = isActiveAdminPath(item.href, pathname);
        return (
          <li key={item.href}>
            <Link
              href={item.href}
              onClick={onNavigate}
              aria-current={active ? "page" : undefined}
              className={cn(
                "block rounded-md px-3 py-3 text-sm md:py-2",
                active
                  ? "bg-muted text-foreground font-medium"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              {item.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

// Fixed column from 768 px up.
export function AdminSidebar({ items }: NavProps) {
  return (
    <nav
      aria-label="Admin"
      className="hidden w-56 shrink-0 border-r p-3 md:block"
    >
      <NavLinks items={items} />
    </nav>
  );
}

// Below 768 px the sidebar becomes a menu button in the header. Same behaviour as
// the marketing menu: closes on a link tap, on Escape and on a tap outside.
export function AdminMobileNav({ items }: NavProps) {
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    const onPointer = (event: PointerEvent) => {
      if (!container.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);

  return (
    <div ref={container} className="md:hidden">
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-11"
        aria-expanded={open}
        aria-controls={open ? "admin-mobile-nav" : undefined}
        aria-label={open ? "Close menu" : "Open menu"}
        onClick={() => setOpen((value) => !value)}
      >
        {open ? (
          <X aria-hidden="true" className="size-5" />
        ) : (
          <Menu aria-hidden="true" className="size-5" />
        )}
      </Button>
      {open ? (
        <nav
          id="admin-mobile-nav"
          aria-label="Admin"
          className="bg-background absolute inset-x-0 top-14 border-b p-3 shadow-sm"
        >
          <NavLinks items={items} onNavigate={() => setOpen(false)} />
        </nav>
      ) : null}
    </div>
  );
}
