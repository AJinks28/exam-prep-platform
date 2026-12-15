import Link from "next/link";
import { BrandLogo } from "@/components/brand-logo";

// The frame of the sign-in pages: the form, with a way back to the homepage above it
// (the owner's instruction of 2026-12-15, DEC-84).
export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <div className="w-full max-w-md space-y-4">
        <Link
          href="/"
          className="text-muted-foreground hover:text-foreground inline-flex min-h-11 items-center text-sm underline-offset-4 hover:underline md:min-h-0"
        >
          <span aria-hidden="true">&larr;&nbsp;</span>Back to the homepage
        </Link>
        <div className="flex justify-center">
          <BrandLogo size={56} />
        </div>
        {children}
      </div>
    </main>
  );
}
