export type AdminNavItem = { label: string; href: string };

// Only pages that exist (no 404 links). Each task adds its own entry as it lands.
export const adminNavItems: readonly AdminNavItem[] = [
  { label: "Overview", href: "/admin" },
  { label: "Subjects", href: "/admin/subjects" },
  { label: "Questions", href: "/admin/questions" },
  { label: "Tests", href: "/admin/tests" },
  { label: "Students", href: "/admin/students" },
  { label: "Subscriptions", href: "/admin/subscriptions" },
  { label: "Referrals", href: "/admin/referrals" },
  { label: "Reports", href: "/admin/reports" },
  { label: "Blogs", href: "/admin/blogs" },
];

// "/admin" is the parent of every admin page, so it matches only itself; any
// other item is active on its own page and on pages below it. The segment check
// keeps "/admin/questions-old" from lighting up "/admin/questions".
export function isActiveAdminPath(href: string, pathname: string): boolean {
  if (href === "/admin") return pathname === "/admin";
  return pathname === href || pathname.startsWith(`${href}/`);
}
