import { useEffect, useState } from "react";

function formatIstHeaderClock(now: Date): string {
  try {
    const datePart = new Intl.DateTimeFormat("en-IN", {
      weekday: "short",
      day: "numeric",
      month: "short",
      timeZone: "Asia/Kolkata",
    }).format(now);
    const timePart = new Intl.DateTimeFormat("en-IN", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
      timeZone: "Asia/Kolkata",
    }).format(now);
    return `${datePart} · ${timePart}`;
  } catch {
    return "";
  }
}

/**
 * Isolated ticking IST clock aligned precisely to the next minute boundary
 * so AppShell and active desks never re-render unnecessarily.
 */
export function LiveIstClock({ className }: { className?: string }) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    let intervalId: number | undefined;
    const msUntilNextMinute = 60_000 - (Date.now() % 60_000) + 50;
    const timeoutId = window.setTimeout(() => {
      setNow(new Date());
      intervalId = window.setInterval(() => setNow(new Date()), 60_000);
    }, msUntilNextMinute);
    return () => {
      window.clearTimeout(timeoutId);
      if (intervalId !== undefined) window.clearInterval(intervalId);
    };
  }, []);

  return <span className={className}>{formatIstHeaderClock(now)}</span>;
}
