import { useCallback, useMemo, useState } from "react";
import { useAuthActions } from "@convex-dev/auth/react";
import { ConvexError } from "convex/values";
import { useConvexAuth, useQuery } from "convex/react";
import { AnimatePresence, motion } from "motion/react";
import {
  Link,
  Navigate,
  Outlet,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from "react-router";
import { api } from "../convex/_generated/api";
import { getHomeRouteForRole, SCREEN_ACCESS } from "../convex/lib/constants";
import { AppShell } from "./components/AppShell";
import { BootSequence } from "./components/BootSequence";
import { BrandMark } from "./components/BrandMark";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { Button } from "./components/ui/button";
import { Card, CardContent } from "./components/ui/card";
import { VIEW_TRANSITION } from "./lib/motion";
import { SessionContext, type SessionUser } from "./lib/session";
import { AdminPage } from "./pages/AdminPage";
import { FrontDeskPage } from "./pages/FrontDeskPage";
import { LoginPage } from "./pages/LoginPage";
import { ResultEntryPage } from "./pages/ResultEntryPage";
import { WorklistPage } from "./pages/WorklistPage";

function FullPageStatus({ message }: { message: string }) {
  return (
    <div className="opd-ambient-canvas flex min-h-dvh flex-col items-center justify-center gap-3 p-6">
      <div className="animate-pulse">
        <BrandMark />
      </div>
      <p className="text-sm text-muted-foreground">{message}</p>
    </div>
  );
}

function useAuthState() {
  const { isAuthenticated, isLoading } = useConvexAuth();
  const me = useQuery(api.users.me, isAuthenticated ? {} : "skip");
  return {
    isAuthenticated,
    isLoading: isLoading || (isAuthenticated && me === undefined),
    user: (me ?? null) as SessionUser | null,
  };
}

/**
 * Single persistent authenticated layout route.
 * Keeps `AppShell` mounted across `/front-desk`, `/worklist`, `/result-entry`,
 * and `/admin` so the glass nav pill glides smoothly and live status stays intact.
 */
function ProtectedLayout() {
  const { isAuthenticated, isLoading, user } = useAuthState();
  const { signOut } = useAuthActions();
  const navigate = useNavigate();
  const location = useLocation();
  const [isSigningOut, setIsSigningOut] = useState(false);

  const signOutSafely = useCallback(
    async (redirectTo?: string) => {
      setIsSigningOut(true);
      await new Promise((resolve) => window.setTimeout(resolve, 100));
      try {
        await signOut();
      } finally {
        navigate(redirectTo ?? "/login", { replace: true });
      }
    },
    [navigate, signOut]
  );

  if (isSigningOut) {
    return <FullPageStatus message="Signing out..." />;
  }
  if (isLoading) {
    return <FullPageStatus message="Loading..." />;
  }
  if (!isAuthenticated || user === null) {
    return <Navigate to="/login" replace />;
  }

  const sessionValue = {
    user,
    canQuery: isAuthenticated && !isSigningOut,
    signOutSafely,
  };

  return (
    <SessionContext.Provider value={sessionValue}>
      <AppShell user={user}>
        <ErrorBoundary
          key={location.pathname}
          fallbackTitle="This view couldn't load"
        >
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={location.pathname}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={VIEW_TRANSITION}
              className="flex min-h-0 flex-1 flex-col lg:h-full"
            >
              <Outlet />
            </motion.div>
          </AnimatePresence>
        </ErrorBoundary>
      </AppShell>
    </SessionContext.Provider>
  );
}

function RoleGuard({
  screen,
  children,
}: {
  screen: keyof typeof SCREEN_ACCESS;
  children: React.ReactNode;
}) {
  const { user } = useAuthState();
  const allowedRoles = useMemo(() => SCREEN_ACCESS[screen], [screen]);

  if (!user) return null;
  const allowed = (allowedRoles as readonly string[]).includes(user.role);
  if (!allowed) {
    const ownerLabel =
      screen === "frontDesk"
        ? "Reception & Admin"
        : screen === "admin"
          ? "Admin"
          : "Lab & Doctor";
    return (
      <div className="mx-auto flex w-full max-w-md flex-1 items-center px-4 py-12">
        <Card className="w-full">
          <CardContent className="space-y-4 p-6">
            <div className="space-y-1">
              <h1 className="text-xl font-semibold tracking-tight text-foreground">
                Restricted
              </h1>
              <p className="text-sm text-muted-foreground">
                Handled by {ownerLabel}.
              </p>
            </div>
            <Button asChild>
              <Link to={getHomeRouteForRole(user.role)}>Back to desk</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }
  return <>{children}</>;
}

function HomeRedirect() {
  const { isAuthenticated, isLoading, user } = useAuthState();
  if (isLoading) {
    return <FullPageStatus message="Loading..." />;
  }
  if (!isAuthenticated || user === null) {
    return <Navigate to="/login" replace />;
  }
  return <Navigate to={getHomeRouteForRole(user.role)} replace />;
}

export function extractErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ConvexError) {
    const data = String(error.data);
    switch (data) {
      case "UNAUTHENTICATED":
        return "Session expired. Sign in again.";
      case "ACCOUNT_INACTIVE":
        return "Account deactivated.";
      case "FORBIDDEN":
        return "Not permitted.";
      case "USERNAME_TAKEN":
        return "Username already in use.";
      case "CANNOT_DEACTIVATE_SELF":
        return "Cannot deactivate your own account.";
      case "USER_NOT_FOUND":
        return "User not found.";
      case "ONLY_DOCTOR_CREDENTIALS":
        return "Credentials apply to doctors only.";
      case "PATIENT_NOT_FOUND":
        return "Patient not found.";
      case "SERVICE_NOT_FOUND":
        return "Service unavailable.";
      case "PACKAGE_NOT_FOUND":
        return "Package unavailable.";
      case "SERVICE_CODE_TAKEN":
        return "Service code already exists.";
      case "PACKAGE_CODE_TAKEN":
        return "Package code already exists.";
      case "BILL_NOT_FOUND":
        return "Bill not found.";
      case "BILL_ALREADY_CANCELLED":
        return "Bill already cancelled.";
      case "CANNOT_CANCEL_SIGNED_BILL":
        return "Signed report exists — cannot cancel.";
      case "CANNOT_CANCEL_BILL_WITH_DUE_PAYMENTS":
        return "Later due payment exists — cannot cancel.";
      case "NO_DUE_BALANCE":
        return "No due balance.";
      case "ORDER_NOT_FOUND":
        return "Order not found.";
      case "INVALID_ORDER_TRANSITION":
        return "Invalid status change.";
      case "TEMPLATE_CODE_TAKEN":
        return "Template code already exists.";
      case "TEMPLATE_NOT_FOUND":
        return "Template not found.";
      case "REPORT_NOT_FOUND":
        return "Report not found.";
      case "VERSION_CONFLICT":
        return "Updated elsewhere. Reload and retry.";
      case "IDEMPOTENCY_KEY_CONFLICT":
        return "Duplicate request key conflict. Please retry.";
      default:
        return data;
    }
  }
  if (error instanceof Error) {
    if (error.message.includes("ACCOUNT_INACTIVE")) {
      return "This account is deactivated. Contact an administrator.";
    }
    if (error.message.includes("USERNAME_TAKEN")) {
      return "That username is already in use.";
    }
    return error.message;
  }
  return fallback;
}

export default function App() {
  const { isLoading } = useAuthState();

  return (
    <BootSequence isReady={!isLoading}>
      <Routes>
        <Route path="/" element={<HomeRedirect />} />
        <Route path="/login" element={<LoginPage />} />
        <Route element={<ProtectedLayout />}>
          <Route
            path="/front-desk"
            element={
              <RoleGuard screen="frontDesk">
                <FrontDeskPage />
              </RoleGuard>
            }
          />
          <Route
            path="/worklist"
            element={
              <RoleGuard screen="worklist">
                <WorklistPage />
              </RoleGuard>
            }
          />
          <Route
            path="/result-entry"
            element={
              <RoleGuard screen="resultEntry">
                <ResultEntryPage />
              </RoleGuard>
            }
          />
          <Route
            path="/admin"
            element={
              <RoleGuard screen="admin">
                <AdminPage />
              </RoleGuard>
            }
          />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BootSequence>
  );
}
