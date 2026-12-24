import { useMemo } from "react";
import { ConvexError } from "convex/values";
import { useConvexAuth, useQuery } from "convex/react";
import { Link, Navigate, Route, Routes } from "react-router";
import { api } from "../convex/_generated/api";
import { getHomeRouteForRole, SCREEN_ACCESS } from "../convex/lib/constants";
import { AppShell } from "./components/AppShell";
import { Button } from "./components/ui/button";
import { AdminPage } from "./pages/AdminPage";
import { FrontDeskPage } from "./pages/FrontDeskPage";
import { LoginPage } from "./pages/LoginPage";
import { ResultEntryPage } from "./pages/ResultEntryPage";
import { WorklistPage } from "./pages/WorklistPage";

function FullPageStatus({ message }: { message: string }) {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-background p-6">
      <p className="text-sm text-muted-foreground">{message}</p>
    </div>
  );
}

function useSessionState() {
  const { isAuthenticated, isLoading } = useConvexAuth();
  const me = useQuery(api.users.me, isAuthenticated ? {} : "skip");
  return {
    isAuthenticated,
    isLoading: isLoading || (isAuthenticated && me === undefined),
    user: me ?? null,
  };
}

function ProtectedRoute({
  screen,
  children,
}: {
  screen: keyof typeof SCREEN_ACCESS;
  children: React.ReactNode;
}) {
  const { isAuthenticated, isLoading, user } = useSessionState();
  const allowedRoles = useMemo(() => SCREEN_ACCESS[screen], [screen]);

  if (isLoading) {
    return <FullPageStatus message="Loading OPD Desk..." />;
  }
  if (!isAuthenticated || user === null) {
    return <Navigate to="/login" replace />;
  }

  const allowed = (allowedRoles as readonly string[]).includes(user.role);
  if (!allowed) {
    return (
      <AppShell user={user}>
        <div className="mx-auto max-w-lg px-6 py-14">
          <div className="space-y-4 rounded-lg border border-border bg-ledger p-6">
            <div className="space-y-1">
              <h1 className="text-xl font-semibold text-foreground">
                Access restricted
              </h1>
              <p className="text-sm text-muted-foreground">
                Your role ({user.role}) cannot open this screen.
              </p>
            </div>
            <Button asChild>
              <Link to={getHomeRouteForRole(user.role)}>
                Go to your workspace
              </Link>
            </Button>
          </div>
        </div>
      </AppShell>
    );
  }

  return <AppShell user={user}>{children}</AppShell>;
}

function HomeRedirect() {
  const { isAuthenticated, isLoading, user } = useSessionState();
  if (isLoading) {
    return <FullPageStatus message="Loading OPD Desk..." />;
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
        return "Your session has expired. Please sign in again.";
      case "ACCOUNT_INACTIVE":
        return "This account is deactivated. Contact an administrator.";
      case "FORBIDDEN":
        return "You do not have permission to perform this action.";
      case "USERNAME_TAKEN":
        return "That username is already in use.";
      case "CANNOT_DEACTIVATE_SELF":
        return "You cannot deactivate your own active admin account.";
      case "USER_NOT_FOUND":
        return "User account was not found.";
      case "ONLY_DOCTOR_CREDENTIALS":
        return "Qualifications and registration numbers apply only to doctors.";
      case "PATIENT_NOT_FOUND":
        return "Patient record was not found.";
      case "SERVICE_NOT_FOUND":
        return "One of the selected services is unavailable.";
      case "PACKAGE_NOT_FOUND":
        return "One of the selected packages is unavailable.";
      case "SERVICE_CODE_TAKEN":
        return "A service with that code already exists.";
      case "PACKAGE_CODE_TAKEN":
        return "A package with that code already exists.";
      case "BILL_NOT_FOUND":
        return "Bill record was not found.";
      case "BILL_ALREADY_CANCELLED":
        return "This bill has already been cancelled.";
      case "CANNOT_CANCEL_SIGNED_BILL":
        return "Cannot cancel a bill with a signed-off report.";
      case "CANNOT_CANCEL_BILL_WITH_DUE_PAYMENTS":
        return "Cannot cancel a bill that has later due payments recorded.";
      case "NO_DUE_BALANCE":
        return "This bill has no remaining due balance.";
      case "ORDER_NOT_FOUND":
        return "Order was not found.";
      case "INVALID_ORDER_TRANSITION":
        return "This order cannot move to that status.";
      case "TEMPLATE_CODE_TAKEN":
        return "A template with that code already exists.";
      case "TEMPLATE_NOT_FOUND":
        return "Template was not found.";
      case "REPORT_NOT_FOUND":
        return "Report version was not found.";
      case "VERSION_CONFLICT":
        return "This record was updated by someone else. Reload and try again.";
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
  return (
    <Routes>
      <Route path="/" element={<HomeRedirect />} />
      <Route path="/login" element={<LoginPage />} />
      <Route
        path="/front-desk"
        element={
          <ProtectedRoute screen="frontDesk">
            <FrontDeskPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/worklist"
        element={
          <ProtectedRoute screen="worklist">
            <WorklistPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/result-entry"
        element={
          <ProtectedRoute screen="resultEntry">
            <ResultEntryPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin"
        element={
          <ProtectedRoute screen="admin">
            <AdminPage />
          </ProtectedRoute>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
