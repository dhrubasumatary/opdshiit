import { useEffect, useState } from "react";
import { useMotionValue, useMotionValueEvent, useReducedMotion, useSpring } from "motion/react";
import { cn } from "@/lib/utils";

const INR_FORMATTER = new Intl.NumberFormat("en-IN", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function useAnimatedPaise(paise: number, animate: boolean) {
  const prefersReduced = useReducedMotion();
  const enabled = animate && !prefersReduced;
  const mv = useMotionValue(paise);
  const spring = useSpring(mv, { stiffness: 320, damping: 32, mass: 0.6 });
  const [display, setDisplay] = useState(paise);

  useEffect(() => {
    if (!enabled) {
      mv.jump(paise);
      setDisplay(paise);
      return;
    }
    mv.set(paise);
  }, [paise, enabled, mv]);

  useMotionValueEvent(spring, "change", (latest) => {
    if (enabled) {
      setDisplay(Math.round(latest));
    }
  });

  return enabled ? display : paise;
}

export function RupeeDisplay({
  paise,
  size = "md",
  tone = "primary",
  animate = false,
  className,
}: {
  paise: number;
  size?: "sm" | "md" | "lg";
  tone?: "primary" | "secondary" | "warn" | "crit";
  animate?: boolean;
  className?: string;
}) {
  const valuePaise = useAnimatedPaise(paise, animate);
  const numeric = INR_FORMATTER.format(valuePaise / 100);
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
        <span className={cn("text-3xl font-semibold tracking-tight", textTone)}>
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
