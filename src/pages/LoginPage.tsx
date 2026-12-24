import { useEffect, useState } from "react";
import { useConvexAuth, useQuery } from "convex/react";
import { useSignInWithUsernamePassword } from "@convex-dev/auth/methods/username-password/react";
import { Hospital, LockKeyhole } from "lucide-react";
import { useNavigate } from "react-router";
import { api } from "../../convex/_generated/api";
import {
  getHomeRouteForRole,
  MIN_PASSWORD_LENGTH,
  normalizeAppUsername,
} from "../../convex/lib/constants";
import { Button } from "../components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "../components/ui/card";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";

function mapSignInError(
  userError:
    | { error: "PASSWORD_TOO_SHORT"; minimumLength: number }
    | { error: "PASSWORD_TOO_LONG"; maximumLength: number }
    | { error: "PASSWORD_HAS_SURROUNDING_WHITESPACE" }
    | { error: "INVALID_CREDENTIALS" }
    | { error: "RATE_LIMITED"; retryAfterMs: number }
    | { error: "USER_NOT_FOUND" }
    | { error: "OTHER_ERROR"; cause: unknown }
): string {
  switch (userError.error) {
    case "USER_NOT_FOUND":
    case "INVALID_CREDENTIALS":
      return "Invalid username or password.";
    case "PASSWORD_TOO_SHORT":
      return `Password must be at least ${userError.minimumLength} characters.`;
    case "PASSWORD_TOO_LONG":
      return `Password must be ${userError.maximumLength} characters or fewer.`;
    case "PASSWORD_HAS_SURROUNDING_WHITESPACE":
      return "Password cannot start or end with spaces.";
    case "RATE_LIMITED": {
      const seconds = Math.max(1, Math.ceil(userError.retryAfterMs / 1000));
      return `Too many login attempts. Please wait ${seconds} seconds and try again.`;
    }
    case "OTHER_ERROR": {
      const detail =
        userError.cause instanceof Error
          ? userError.cause.message
          : String(userError.cause ?? "");
      if (detail.includes("ACCOUNT_INACTIVE")) {
        return "This account is deactivated. Contact an administrator.";
      }
      return "Could not sign in. Please try again.";
    }
  }
}

export function LoginPage() {
  const { isAuthenticated, isLoading } = useConvexAuth();
  const me = useQuery(api.users.me, isAuthenticated ? {} : "skip");
  const { signIn, pending } = useSignInWithUsernamePassword(api.auth);
  const navigate = useNavigate();

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isLoading && isAuthenticated && me) {
      navigate(getHomeRouteForRole(me.role), { replace: true });
    }
  }, [isAuthenticated, isLoading, me, navigate]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const normalizedUsername = normalizeAppUsername(username);
    if (!normalizedUsername) {
      setError("Enter your username.");
      return;
    }
    if (password.length < MIN_PASSWORD_LENGTH) {
      setError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
      return;
    }

    const result = await signIn({
      username: normalizedUsername,
      password,
    });
    if (result.status !== "complete") {
      setError(mapSignInError(result.userError));
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-6">
      <div className="w-full max-w-sm space-y-5">
        <div className="flex flex-col items-center gap-2 text-center">
          <div className="flex size-11 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-sm">
            <Hospital className="size-6" />
          </div>
          <div>
            <h1 className="text-xl font-semibold tracking-tight">OPD Desk</h1>
            <p className="text-sm text-muted-foreground">
              Hospital outpatient workflow prototype
            </p>
          </div>
        </div>

        <Card>
          <CardHeader className="pb-4">
            <CardTitle className="flex items-center gap-2 text-base">
              <LockKeyhole className="size-4 text-muted-foreground" />
              Staff sign in
            </CardTitle>
            <CardDescription>
              Use your assigned username and password.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form className="space-y-4" onSubmit={handleSubmit} noValidate>
              <div className="space-y-1.5">
                <Label htmlFor="login-username">Username</Label>
                <Input
                  id="login-username"
                  name="username"
                  type="text"
                  autoComplete="username"
                  autoFocus
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="e.g. admin"
                  disabled={pending}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="login-password">Password</Label>
                <Input
                  id="login-password"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  disabled={pending}
                />
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
                >
                  {error}
                </div>
              )}

              <Button type="submit" className="w-full" disabled={pending}>
                {pending ? "Signing in..." : "Sign in"}
              </Button>
            </form>

            <p className="mt-4 text-center text-xs text-muted-foreground">
              Open signup is disabled. Contact an administrator for an account.
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
