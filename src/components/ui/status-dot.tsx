import { cn } from "@/lib/utils";

export type StatusTone = "ok" | "info" | "warn" | "crit" | "muted";

const DOT_COLORS: Record<StatusTone, string> = {
  ok: "bg-[#275A44]",
  info: "bg-[#1E4E68]",
  warn: "bg-[#7C4A03]",
  crit: "bg-[#8E2420]",
  muted: "bg-[#8F8980]",
};

const TEXT_COLORS: Record<StatusTone, string> = {
  ok: "text-[#1C1917]",
  info: "text-[#1C1917]",
  warn: "text-[#7C4A03]",
  crit: "text-[#8E2420]",
  muted: "text-[#57534E]",
};

/**
 * Replaces noisy pastel pill badges in tables with a quiet 6px status dot + text.
 */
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
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap text-[13px]",
        TEXT_COLORS[tone],
        className
      )}
    >
      <span
        aria-hidden="true"
        className={cn("size-[6px] shrink-0 rounded-full", DOT_COLORS[tone])}
      />
      {!dotOnly && <span>{label}</span>}
    </span>
  );
}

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
      ? "text-[#7C4A03]"
      : tone === "crit"
        ? "text-[#8E2420]"
        : tone === "secondary"
          ? "text-[#57534E]"
          : "text-[#1C1917]";

  if (size === "lg") {
    return (
      <span
        className={cn(
          "inline-flex items-baseline gap-1 tabular-nums",
          className
        )}
      >
        <span className="text-[16px] font-normal text-[#57534E]">₹</span>
        <span
          className={cn(
            "text-[28px] leading-[34px] font-medium tracking-[-0.02em]",
            textTone
          )}
        >
          {numeric}
        </span>
      </span>
    );
  }

  return (
    <span
      className={cn(
        "tabular-nums whitespace-nowrap",
        size === "sm" ? "text-[13px]" : "text-[14px]",
        textTone,
        className
      )}
    >
      ₹{numeric}
    </span>
  );
}

export function Keycap({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <kbd
      className={cn(
        "opd-mono inline-flex h-[20px] min-w-[20px] items-center justify-center rounded-[4px] border border-[#DDDAD0] bg-white px-1.5 text-[11px] leading-none text-[#57534E]",
        className
      )}
    >
      {children}
    </kbd>
  );
}
