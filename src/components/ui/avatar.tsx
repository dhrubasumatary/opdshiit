import { cn } from "@/lib/utils";
import { getInitials } from "@/lib/format";

export function Avatar({
  name,
  fallback = "ST",
  tone = "neutral",
  size = "default",
  className,
}: {
  name: string;
  fallback?: string;
  tone?: "neutral" | "accent";
  size?: "sm" | "default";
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full border text-xs font-semibold select-none",
        size === "sm" ? "size-7" : "size-8",
        tone === "accent"
          ? "border-accent-border bg-accent text-primary"
          : "border-border bg-muted text-secondary-foreground",
        className
      )}
    >
      {getInitials(name, fallback)}
    </span>
  );
}
