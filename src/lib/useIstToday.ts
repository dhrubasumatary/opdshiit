import { useEffect, useState } from "react";
import { getIstBusinessDate } from "./format";

/**
 * Returns the live IST business date (YYYY-MM-DD), refreshing every 60s
 * so open browser tabs roll over cleanly at 00:00 IST.
 */
export function useIstToday(): string {
  const [today, setToday] = useState(() => getIstBusinessDate());

  useEffect(() => {
    const id = window.setInterval(() => {
      const next = getIstBusinessDate();
      setToday((prev) => (prev === next ? prev : next));
    }, 60_000);
    return () => window.clearInterval(id);
  }, []);

  return today;
}
