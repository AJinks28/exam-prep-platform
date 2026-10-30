import { cn } from "@/lib/utils";

type SectionProps = {
  id?: string;
  title: string;
  description?: string;
  tinted?: boolean;
  children: React.ReactNode;
};

// One homepage section: consistent spacing, heading and anchor offset for the
// sticky header.
export function Section({
  id,
  title,
  description,
  tinted = false,
  children,
}: SectionProps) {
  return (
    <section
      id={id}
      aria-labelledby={id ? `${id}-title` : undefined}
      className={cn("scroll-mt-16 py-12 sm:py-16", tinted && "bg-muted/40")}
    >
      <div className="mx-auto max-w-6xl px-4">
        <h2
          id={id ? `${id}-title` : undefined}
          className="text-2xl font-semibold tracking-tight sm:text-3xl"
        >
          {title}
        </h2>
        {description ? (
          <p className="text-muted-foreground mt-2 max-w-2xl">{description}</p>
        ) : null}
        <div className="mt-8">{children}</div>
      </div>
    </section>
  );
}
