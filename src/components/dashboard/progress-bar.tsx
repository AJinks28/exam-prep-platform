import { cn } from "@/lib/utils";

// A bar with the figure beside it as text: the colour never carries the meaning alone,
// and a screen reader gets a progressbar with its name and value.
export function ProgressBar({
  percent,
  label,
  className,
}: {
  percent: number;
  label: string;
  className?: string;
}) {
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      // Rounded down: only a complete bar announces 100.
      aria-valuenow={Math.floor(percent)}
      className={cn(
        "bg-muted h-2 w-full overflow-hidden rounded-full",
        className,
      )}
    >
      <div
        className="bg-foreground h-full rounded-full"
        style={{ width: `${percent}%` }}
      />
    </div>
  );
}
