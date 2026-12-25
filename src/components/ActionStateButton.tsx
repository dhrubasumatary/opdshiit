import { useState } from "react";
import { AlertCircle, Check, Copy, Loader2, type LucideIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { Button, type buttonVariants } from "@/components/ui/button";
import type { VariantProps } from "class-variance-authority";
import { DUR, SPRING_POP, type ActionState } from "@/lib/motion";
import { cn } from "@/lib/utils";

export function StatefulIcon({
  state,
  idleIcon: IdleIcon,
  className,
}: {
  state: ActionState;
  idleIcon: LucideIcon;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "relative inline-flex size-4 shrink-0 items-center justify-center",
        className
      )}
    >
      <AnimatePresence mode="wait" initial={false}>
        {state === "loading" ? (
          <motion.span
            key="loading"
            initial={{ opacity: 0, scale: 0.7 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.7 }}
            transition={{ duration: DUR.micro }}
            className="inline-flex"
          >
            <Loader2 className="size-3.5 animate-spin" />
          </motion.span>
        ) : state === "success" ? (
          <motion.span
            key="success"
            initial={{ opacity: 0, scale: 0.6 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.7 }}
            transition={SPRING_POP}
            className="inline-flex"
          >
            <Check className="size-3.5" />
          </motion.span>
        ) : state === "error" ? (
          <motion.span
            key="error"
            initial={{ opacity: 0, x: 0 }}
            animate={{ opacity: 1, x: [0, -2, 2, -1, 0] }}
            exit={{ opacity: 0 }}
            transition={{ duration: DUR.enter }}
            className="inline-flex"
          >
            <AlertCircle className="size-3.5" />
          </motion.span>
        ) : (
          <motion.span
            key="idle"
            initial={{ opacity: 0, scale: 0.85 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.85 }}
            transition={{ duration: DUR.micro }}
            className="inline-flex"
          >
            <IdleIcon className="size-3.5" />
          </motion.span>
        )}
      </AnimatePresence>
    </span>
  );
}

export function ActionStateButton({
  state,
  idleIcon,
  idleLabel,
  loadingLabel,
  successLabel,
  variant = "default",
  size = "default",
  className,
  disabled,
  children,
  ...props
}: Omit<React.ComponentProps<"button">, "children"> &
  VariantProps<typeof buttonVariants> & {
    state: ActionState;
    idleIcon: LucideIcon;
    idleLabel?: React.ReactNode;
    loadingLabel?: React.ReactNode;
    successLabel?: React.ReactNode;
    children?: React.ReactNode;
  }) {
  const isOutlineLike = variant === "outline" || variant === "ghost";
  return (
    <Button
      variant={variant}
      size={size}
      disabled={disabled || state === "loading"}
      className={cn(
        "transition-colors duration-150 active:scale-[0.975]",
        state === "success" &&
          (isOutlineLike
            ? "border-success-border bg-success-bg text-success hover:bg-success-bg hover:text-success"
            : "bg-success text-primary-foreground hover:bg-success"),
        className
      )}
      {...props}
    >
      <StatefulIcon state={state} idleIcon={idleIcon} />
      <span>
        {state === "loading"
          ? (loadingLabel ?? idleLabel ?? children)
          : state === "success"
            ? (successLabel ?? idleLabel ?? children)
            : (idleLabel ?? children)}
      </span>
    </Button>
  );
}

export function CopyChip({
  value,
  label,
  className,
}: {
  value: string;
  label?: string;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1100);
    } catch {
      // Clipboard may be blocked on insecure origins — ignore silently.
    }
  }

  return (
    <Button
      type="button"
      variant="secondary"
      size="sm"
      onClick={() => void handleCopy()}
      title={copied ? "Copied" : `Copy ${value}`}
      aria-label={`Copy ${value}`}
      className={cn(
        "gap-1.5 px-2 font-mono text-xs tabular-nums",
        copied && "border-success-border bg-success-bg text-success hover:bg-success-bg hover:text-success",
        className
      )}
    >
      <span>{label ?? value}</span>
      <StatefulIcon
        state={copied ? "success" : "idle"}
        idleIcon={Copy}
        className="size-3 opacity-75"
      />
    </Button>
  );
}
