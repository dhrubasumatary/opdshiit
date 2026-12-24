import { cn } from "@/lib/utils";

const INR_FORMATTER = new Intl.NumberFormat("en-IN", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function RupeeDisplay({
  paise,
  size = "md",
  tone = "primary",
  className,
}: {
  paise: number;
  size?: "sm" | "md" | "lg";
  tone?: "primary" | "secondary" | "warn" | "crit";
  className?: string;
}) {
  const numeric = INR_FORMATTER.format(paise / 100);
  const textTone =
    tone === "warn"
      ? "text-warning"
      : tone === "crit"
        ? "text-destructive-text"
        : tone === "secondary"
          ? "text-secondary-foreground"
          : "text-foreground";

  if (size === "lg") {
    return (
      <span
        className={cn(
          "inline-flex items-baseline gap-1 tabular-nums",
          className
        )}
      >
        <span className="text-base font-normal text-secondary-foreground">₹</span>
        <span className={cn("text-2xl font-semibold tracking-tight", textTone)}>
          {numeric}
        </span>
      </span>
    );
  }

  return (
    <span
      className={cn(
        "whitespace-nowrap tabular-nums",
        size === "sm" ? "text-xs" : "text-sm",
        textTone,
        className
      )}
    >
      ₹{numeric}
    </span>
  );
}
