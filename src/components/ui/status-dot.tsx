import { cn } from "@/lib/utils";

export type StatusTone = "ok" | "info" | "warn" | "crit" | "muted";

const DOT_COLORS: Record<StatusTone, string> = {
  ok: "bg-success",
  info: "bg-info",
  warn: "bg-warning",
  crit: "bg-destructive-text",
  muted: "bg-input",
};

const TEXT_COLORS: Record<StatusTone, string> = {
  ok: "text-foreground",
  info: "text-foreground",
  warn: "text-warning",
  crit: "text-destructive-text",
  muted: "text-secondary-foreground",
};

export function StatusDot({
  tone,
  label,
  className,
  dotOnly = false,
}: {
  tone: StatusTone;
  label: string;
  className?: string;
  dotOnly?: boolean;
}) {
  return (
    <span
      title={dotOnly ? label : undefined}
      aria-label={dotOnly ? label : undefined}
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap text-xs",
        TEXT_COLORS[tone],
        className
      )}
    >
      <span
        aria-hidden="true"
        className={cn("size-1.5 shrink-0 rounded-full", DOT_COLORS[tone])}
      />
      {!dotOnly && <span>{label}</span>}
    </span>
  );
}
