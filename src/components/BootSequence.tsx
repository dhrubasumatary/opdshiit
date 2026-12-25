import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { EASE_OPTICAL } from "../lib/motion";
import { BrandMark } from "./BrandMark";

const BOOT_STORAGE_KEY = "opd_desk_boot_seen_v1";

const BootContext = createContext({ didBoot: false });

export function useBootContext() {
  return useContext(BootContext);
}

function shouldRunBoot(): boolean {
  if (typeof window === "undefined") return false;
  try {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return false;
    }
    const params = new URLSearchParams(window.location.search);
    if (params.get("boot") === "1") {
      return true;
    }
    return window.sessionStorage.getItem(BOOT_STORAGE_KEY) !== "1";
  } catch {
    return false;
  }
}

function markBootSeen() {
  try {
    window.sessionStorage.setItem(BOOT_STORAGE_KEY, "1");
  } catch {
    // Ignore storage errors (private mode).
  }
}

/**
 * Calm, bright iOS-style startup curtain (~900ms) dissolving directly into the app.
 * Replays via `?boot=1`; skips immediately on click/key or reduced motion.
 */
export function BootSequence({
  isReady,
  children,
}: {
  isReady: boolean;
  children: React.ReactNode;
}) {
  const [initialBoot] = useState(shouldRunBoot);
  const [phase, setPhase] = useState<"running" | "locking" | "done">(
    initialBoot ? "running" : "done"
  );
  const [minElapsed, setMinElapsed] = useState(!initialBoot);
  const startedExitRef = useRef(false);

  useEffect(() => {
    document.documentElement.classList.remove("opd-preboot");
  }, []);

  const finishBoot = useCallback(() => {
    if (startedExitRef.current) return;
    startedExitRef.current = true;
    markBootSeen();
    setPhase("done");
  }, []);

  useEffect(() => {
    if (!initialBoot) return;
    const timer = window.setTimeout(() => setMinElapsed(true), 760);
    return () => window.clearTimeout(timer);
  }, [initialBoot]);

  useEffect(() => {
    if (phase !== "running" || !minElapsed || !isReady) return;
    setPhase("locking");
  }, [phase, minElapsed, isReady]);

  useEffect(() => {
    if (phase !== "locking") return;
    const timer = window.setTimeout(finishBoot, 200);
    return () => window.clearTimeout(timer);
  }, [phase, finishBoot]);

  useEffect(() => {
    if (phase === "done") return;
    const onSkip = () => finishBoot();
    window.addEventListener("pointerdown", onSkip, { once: true });
    window.addEventListener("keydown", onSkip, { once: true });
    return () => {
      window.removeEventListener("pointerdown", onSkip);
      window.removeEventListener("keydown", onSkip);
    };
  }, [phase, finishBoot]);

  const showOverlay = phase !== "done";

  return (
    <BootContext.Provider value={{ didBoot: initialBoot }}>
      <div className="min-h-dvh">{children}</div>

      <AnimatePresence>
        {showOverlay && (
          <motion.div
            key="opd-boot-curtain"
            role="status"
            aria-live="polite"
            aria-label="Opening OPD Desk"
            initial={{ opacity: 1 }}
            exit={{ opacity: 0, scale: 1.02 }}
            transition={{ duration: 0.28, ease: EASE_OPTICAL }}
            className="opd-boot-curtain opd-no-print fixed inset-0 z-50 flex flex-col items-center justify-center select-none"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 6 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ duration: 0.42, ease: EASE_OPTICAL }}
              className="flex flex-col items-center"
            >
              <BrandMark size="boot" />
              <div className="mt-5 text-xl font-semibold tracking-tight text-foreground">
                OPD Desk
              </div>
              <div className="opd-boot-track mt-5 h-1 w-28 overflow-hidden rounded-full">
                <motion.div
                  className="opd-boot-fill h-full w-full origin-left rounded-full"
                  initial={{ scaleX: 0.12 }}
                  animate={{ scaleX: phase === "locking" ? 1 : 0.86 }}
                  transition={{ duration: phase === "locking" ? 0.18 : 0.72, ease: EASE_OPTICAL }}
                />
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </BootContext.Provider>
  );
}
