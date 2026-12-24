import { useEffect, useState } from "react";
import { useConvexAuth, useQuery } from "convex/react";
import { useSignInWithUsernamePassword } from "@convex-dev/auth/methods/username-password/react";
import { useNavigate } from "react-router";
import { api } from "../../convex/_generated/api";
import {
  getHomeRouteForRole,
  MIN_PASSWORD_LENGTH,
  normalizeAppUsername,
} from "../../convex/lib/constants";
import { OfflineBanner, useIsOffline } from "../components/OfflineBanner";
import { Button } from "../components/ui/button";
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
      return `Too many attempts. Wait ${seconds} seconds and try again.`;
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
  const isOffline = useIsOffline();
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

    if (isOffline) {
      setError("Offline — cannot sign in until connection returns.");
      return;
    }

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
    <div className="flex min-h-screen flex-col bg-[#F3F5F7]">
      <OfflineBanner message="Offline — cannot sign in until connection returns." />

      <div className="flex flex-1 items-center justify-center px-5 py-12">
        <div className="w-full max-w-[380px] space-y-5">
          <div className="space-y-1">
            <h1 className="text-[20px] leading-[28px] font-semibold tracking-tight text-[#111C21]">
              OPD Desk
            </h1>
            <p className="text-[14px] text-[#64747C]">
              Sign in with your staff account.
            </p>
          </div>

          <form
            className="space-y-4 rounded-[8px] border border-[#DCE2E6] bg-white p-6"
            onSubmit={handleSubmit}
            noValidate
          >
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
                disabled={pending || isOffline}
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
                disabled={pending || isOffline}
              />
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-[6px] border border-[#F3C4C0] bg-[#FDF2F2] px-3 py-2 text-[14px] leading-5 text-[#B42318]"
              >
                {error}
              </div>
            )}

            <Button type="submit" className="w-full" disabled={pending || isOffline}>
              {pending ? "Signing in..." : "Sign in"}
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}
