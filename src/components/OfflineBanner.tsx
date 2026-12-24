import { useEffect, useState } from "react";
import { useConvexConnectionState } from "convex/react";

export function useIsOffline(): boolean {
  const [browserOffline, setBrowserOffline] = useState(
    () => typeof navigator !== "undefined" && !navigator.onLine
  );
  const connection = useConvexConnectionState();

  useEffect(() => {
    function handleOnline() {
      setBrowserOffline(false);
    }
    function handleOffline() {
      setBrowserOffline(true);
    }
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  const convexDisconnected =
    connection.hasEverConnected && !connection.isWebSocketConnected;

  return browserOffline || convexDisconnected;
}

export function OfflineBanner({ message }: { message: string }) {
  const isOffline = useIsOffline();
  if (!isOffline) return null;

  return (
    <div
      role="status"
      className="border-b border-[#EAD6B4] bg-[#FAF3E6] text-[#7C4A03]"
    >
      <div className="px-6 py-2 text-[13px] leading-5 font-medium">
        {message}
      </div>
    </div>
  );
}
