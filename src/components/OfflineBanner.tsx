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
      className="border-b border-[#F2CFA0] bg-[#FEF6EA] text-[#9A3D08]"
    >
      <div className="mx-auto max-w-[960px] px-5 py-2 text-[14px] leading-5 font-medium">
        {message}
      </div>
    </div>
  );
}
