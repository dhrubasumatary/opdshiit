import { useMemo } from "react";
import { ConvexError } from "convex/values";
import { useConvexAuth, useQuery } from "convex/react";
import { Navigate, Route, Routes } from "react-router";
import { api } from "../convex/_generated/api";
import { getHomeRouteForRole, SCREEN_ACCESS } from "../convex/lib/constants";
import { AppShell } from "./components/AppShell";
import { LoginPage } from "./pages/LoginPage";
import { FrontDeskPage } from "./pages/FrontDeskPage";
import { WorklistPage } from "./pages/WorklistPage";
import { ResultEntryPage } from "./pages/ResultEntryPage";
import { AdminPage } from "./pages/AdminPage";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./components/ui/card";
import { Button } from "./components/ui/button";
import { Link } from "react-router";

function FullPageStatus({ message }: { message: string }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-6">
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
        <div className="mx-auto max-w-lg py-12">
          <Card>
            <CardHeader>
              <CardTitle>Access restricted</CardTitle>
              <CardDescription>
                Your role ({user.role}) cannot open this screen.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild>
                <Link to={getHomeRouteForRole(user.role)}>Go to your workspace</Link>
              </Button>
            </CardContent>
          </Card>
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
