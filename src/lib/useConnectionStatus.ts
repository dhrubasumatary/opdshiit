import { useEffect, useState } from "react";
import { useConvexConnectionState } from "convex/react";

export type LiveConnectionStatus =
  | "live"
  | "syncing"
  | "connecting"
  | "reconnecting"
  | "offline";

export function useConnectionStatus(): {
  status: LiveConnectionStatus;
  retries: number;
  inflightMutations: number;
} {
  const conn = useConvexConnectionState();
  const [browserOnline, setBrowserOnline] = useState(() =>
    typeof navigator !== "undefined" ? navigator.onLine : true
  );

  useEffect(() => {
    const onOnline = () => setBrowserOnline(true);
    const onOffline = () => setBrowserOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  let status: LiveConnectionStatus;
  if (!browserOnline) {
    status = "offline";
  } else if (!conn.isWebSocketConnected) {
    status = conn.hasEverConnected ? "reconnecting" : "connecting";
  } else if (conn.inflightMutations > 0) {
    status = "syncing";
  } else {
    status = "live";
  }

  return {
    status,
    retries: conn.connectionRetries,
    inflightMutations: conn.inflightMutations,
  };
}
