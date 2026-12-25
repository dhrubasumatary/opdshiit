import { useEffect, useState } from "react";
import { useConvexAuth, useQuery } from "convex/react";
import { useSignInWithUsernamePassword } from "@convex-dev/auth/methods/username-password/react";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { motion } from "motion/react";
import { useNavigate, useSearchParams } from "react-router";
import { api } from "../../convex/_generated/api";
import {
  getHomeRouteForRole,
  MIN_PASSWORD_LENGTH,
  normalizeAppUsername,
} from "../../convex/lib/constants";
import { useBootContext } from "../components/BootSequence";
import { BrandMark } from "../components/BrandMark";
import { OfflineBanner, useIsOffline } from "../components/OfflineBanner";
import { Alert, AlertDescription } from "../components/ui/alert";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import { DUR, EASE_OPTICAL } from "../lib/motion";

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
      return `Minimum ${userError.minimumLength} characters.`;
    case "PASSWORD_TOO_LONG":
      return `Maximum ${userError.maximumLength} characters.`;
    case "PASSWORD_HAS_SURROUNDING_WHITESPACE":
      return "Remove leading or trailing spaces.";
    case "RATE_LIMITED": {
      const seconds = Math.max(1, Math.ceil(userError.retryAfterMs / 1000));
      return `Wait ${seconds}s and try again.`;
    }
    case "OTHER_ERROR": {
      const detail =
        userError.cause instanceof Error
          ? userError.cause.message
          : String(userError.cause ?? "");
      if (detail.includes("ACCOUNT_INACTIVE")) {
        return "Account deactivated.";
      }
      return "Sign-in failed.";
    }
  }
}

export function LoginPage() {
  const { isAuthenticated, isLoading } = useConvexAuth();
  const me = useQuery(api.users.me, isAuthenticated ? {} : "skip");
  const { signIn, pending } = useSignInWithUsernamePassword(api.auth);
  const { didBoot } = useBootContext();
  const isOffline = useIsOffline();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const prefillUsername = searchParams.get("username") ?? "";

  const [username, setUsername] = useState(prefillUsername);
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (prefillUsername) {
      setUsername(prefillUsername);
      setPassword("");
      setError(null);
    }
  }, [prefillUsername]);

  useEffect(() => {
    if (!isLoading && isAuthenticated && me) {
      navigate(getHomeRouteForRole(me.role), { replace: true });
    }
  }, [isAuthenticated, isLoading, me, navigate]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (isOffline) {
      setError("Offline.");
      return;
    }

    const normalizedUsername = normalizeAppUsername(username);
    if (!normalizedUsername) {
      setError("Enter username.");
      return;
    }
    if (password.length < MIN_PASSWORD_LENGTH) {
      setError(`Minimum ${MIN_PASSWORD_LENGTH} characters.`);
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
    <div className="opd-ambient-canvas opd-login-optics flex min-h-dvh flex-col">
      <OfflineBanner message="Offline — sign in paused until connected." />

      <main className="flex flex-1 flex-col items-center justify-center px-4 py-12">
        <motion.div
          initial={didBoot ? false : { opacity: 0, y: 12, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: DUR.enter, ease: EASE_OPTICAL }}
          className="w-full max-w-sm space-y-7"
        >
          <div className="flex flex-col items-center gap-3.5 text-center">
            <BrandMark size="lg" />
            <div className="space-y-1">
              <h1 className="text-2xl font-semibold tracking-tight text-foreground">
                OPD Desk
              </h1>
              <p className="text-sm text-muted-foreground">
                Outpatient &amp; Diagnostics
              </p>
            </div>
          </div>

          <div className="opd-glass-login opd-rim-strong rounded-3xl p-7">
            <form
              className="relative z-10 space-y-4"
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
                  autoFocus={!prefillUsername}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  disabled={pending || isOffline}
                  className="bg-card/80"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="login-password">Password</Label>
                <div className="relative">
                  <Input
                    id="login-password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    autoFocus={Boolean(prefillUsername)}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    disabled={pending || isOffline}
                    className="bg-card/80 pr-10"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => setShowPassword((v) => !v)}
                    disabled={pending || isOffline}
                    aria-pressed={showPassword}
                    aria-controls="login-password"
                    aria-label={
                      showPassword
                        ? "Mask input characters"
                        : "Reveal input characters"
                    }
                    className="absolute top-1 right-1 text-muted-foreground hover:bg-transparent hover:text-foreground"
                  >
                    {showPassword ? (
                      <EyeOff className="size-4" />
                    ) : (
                      <Eye className="size-4" />
                    )}
                  </Button>
                </div>
              </div>

              {error && (
                <Alert variant="destructive">
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              )}

              <Button
                type="submit"
                size="lg"
                className="w-full"
                disabled={pending || isOffline}
              >
                {pending && <Loader2 className="size-4 animate-spin" />}
                {pending ? "Signing in..." : "Sign in"}
              </Button>
            </form>
          </div>
        </motion.div>
      </main>
    </div>
  );
}
