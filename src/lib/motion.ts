import { useCallback, useEffect, useRef, useState } from "react";

/** Single unified stroke weight for all Lucide icons across the app. */
export const ICON_STROKE = 1.75;

/** Crisp clinical deceleration curve (no cartoonish bounce). */
export const EASE_CLINICAL = [0.22, 1, 0.36, 1] as const;

/** Slightly softer optical settle for glass modals and floating cards. */
export const EASE_OPTICAL = [0.16, 1, 0.3, 1] as const;

/** Liquid glass lens thumb — tight, silky critically damped spring. */
export const SPRING_THUMB = {
  type: "spring" as const,
  stiffness: 460,
  damping: 36,
  mass: 0.85,
};

/** Glass overlay/dialog spring. */
export const SPRING_OVERLAY = {
  type: "spring" as const,
  stiffness: 380,
  damping: 34,
  mass: 0.9,
};

/** Micro-pop spring for checkmarks, H/L flags, and quantity updates. */
export const SPRING_POP = {
  type: "spring" as const,
  stiffness: 460,
  damping: 32,
  mass: 0.7,
};

export const DUR = {
  micro: 0.12,
  fast: 0.16,
  feedback: 0.18,
  enter: 0.24,
} as const;

export const VIEW_TRANSITION = {
  duration: DUR.fast,
  ease: EASE_CLINICAL,
} as const;

export const ROW_TRANSITION = {
  duration: DUR.micro,
  ease: EASE_CLINICAL,
} as const;

export const EASE_BOOT_WAKE = [0.2, 0.9, 0.25, 1] as const;

export const BOOT = {
  ignite: 0.16,
  assemble: 0.46,
  sheen: 0.42,
  fill: 0.52,
  lock: 0.16,
  dissolve: 0.3,
  minMs: 1120,
} as const;

export type ActionState = "idle" | "loading" | "success" | "error";

/**
 * Manages transient button feedback (idle -> loading -> success/error -> idle)
 * with automatic unmount cleanup.
 */
export function useActionFeedback(resetMs = 1000) {
  const [state, setState] = useState<ActionState>("idle");
  const timerRef = useRef<number | null>(null);

  const clear = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => clear, [clear]);

  const setFeedback = useCallback(
    (next: ActionState, autoReset = next === "success" || next === "error") => {
      clear();
      setState(next);
      if (autoReset) {
        timerRef.current = window.setTimeout(() => {
          setState("idle");
          timerRef.current = null;
        }, resetMs);
      }
    },
    [clear, resetMs]
  );

  const flashSuccess = useCallback(() => setFeedback("success", true), [setFeedback]);
  const flashError = useCallback(() => setFeedback("error", true), [setFeedback]);
  const reset = useCallback(() => setFeedback("idle", false), [setFeedback]);

  return { state, setFeedback, flashSuccess, flashError, reset };
}
