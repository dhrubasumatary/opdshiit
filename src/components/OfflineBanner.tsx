import { useEffect, useRef, useState } from "react";
import { WifiOff } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { toast } from "sonner";
import { useConnectionStatus } from "../lib/useConnectionStatus";

export function useIsOffline(): boolean {
  const { status } = useConnectionStatus();
  return status === "offline" || status === "reconnecting";
}

/**
 * Non-jumping floating glass connectivity pill.
 * Debounces brief reconnect blips by 1.2s so the UI never jolts on transient drops.
 */
export function OfflineBanner({ message }: { message: string }) {
  const { status } = useConnectionStatus();
  const [visible, setVisible] = useState(false);
  const prevStatusRef = useRef(status);

  useEffect(() => {
    const prev = prevStatusRef.current;
    prevStatusRef.current = status;

    if ((prev === "offline" || prev === "reconnecting") && status === "live") {
      setVisible(false);
      toast.success("Back online", { duration: 2000 });
      return;
    }

    if (status === "offline" || status === "reconnecting") {
      const id = window.setTimeout(() => setVisible(true), status === "offline" ? 150 : 1200);
      return () => window.clearTimeout(id);
    }

    setVisible(false);
  }, [status]);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          role="status"
          aria-live="polite"
          initial={{ opacity: 0, y: -12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -12 }}
          transition={{ duration: 0.16 }}
          className="opd-glass-warn opd-no-print fixed top-16 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full border border-warning-border px-4 py-1.5 text-xs font-medium text-warning shadow-glass-pill"
        >
          <WifiOff className="size-3.5 shrink-0" />
          <span className="whitespace-nowrap">{message}</span>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
