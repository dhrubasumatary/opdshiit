import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ConvexReactClient } from "convex/react";
import { ConvexAuthProvider } from "@convex-dev/auth/react";
import { MotionConfig } from "motion/react";
import { BrowserRouter } from "react-router";
import { Toaster } from "sonner";
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/500.css";
import { api } from "../convex/_generated/api";
import App from "./App";
import { ErrorBoundary } from "./components/ErrorBoundary";
import "./index.css";

const convexUrl = import.meta.env.VITE_CONVEX_URL as string | undefined;

if (!convexUrl) {
  throw new Error(
    "VITE_CONVEX_URL is missing. Start local Convex with `npx convex dev` to populate .env.local."
  );
}

const convex = new ConvexReactClient(convexUrl);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ConvexAuthProvider
      client={convex}
      api={{
        refreshSession: api.auth.refreshSession,
        signOut: api.auth.signOut,
        isAuthenticated: api.auth.isAuthenticated,
      }}
    >
      <MotionConfig reducedMotion="user">
        <BrowserRouter>
          <ErrorBoundary fallbackTitle="OPD Desk hit an unexpected error">
            <App />
          </ErrorBoundary>
          <Toaster
            position="bottom-right"
            richColors
            closeButton
            toastOptions={{
              className: "rounded-xl border-glass-divider font-sans text-sm",
            }}
          />
        </BrowserRouter>
      </MotionConfig>
    </ConvexAuthProvider>
  </StrictMode>
);
