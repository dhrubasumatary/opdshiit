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
import { StatusDot } from "../components/ui/status-dot";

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
    <div className="flex min-h-screen flex-col bg-white">
      <OfflineBanner message="Offline — cannot sign in until connection returns." />

      <div className="grid flex-1 lg:grid-cols-[45%_55%]">
        {/* Left 45% — White editorial sign-in column */}
        <div className="flex flex-col justify-between bg-white px-8 py-10 sm:px-14 lg:px-16">
          <div className="flex items-center gap-2.5">
            <div
              aria-hidden="true"
              className="flex size-7 items-center justify-center rounded-[6px] bg-[#1F5C58] text-white"
            >
              <svg
                viewBox="0 0 16 16"
                className="size-4"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
              >
                <path d="M8 3v10M3 8h10" />
              </svg>
            </div>
            <span className="text-[15px] font-semibold tracking-tight text-[#1C1917]">
              OPD Desk
            </span>
          </div>

          <div className="mx-auto w-full max-w-[360px] py-12">
            <div className="space-y-1.5 pb-7">
              <h1 className="text-[24px] leading-[32px] font-semibold tracking-[-0.02em] text-[#1C1917]">
                Sign in to OPD Desk
              </h1>
              <p className="text-[14px] text-[#6B655E]">
                Enter your staff credentials to continue your shift.
              </p>
            </div>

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
                  disabled={pending || isOffline}
                  className="h-[42px]"
                  placeholder="reception, lab, doctor, or admin"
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
                  className="h-[42px]"
                />
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-[6px] border border-[#E8C5C3] bg-[#FAEDEC] px-3 py-2 text-[13px] leading-5 text-[#8E2420]"
                >
                  {error}
                </div>
              )}

              <Button
                type="submit"
                size="lg"
                className="w-full"
                disabled={pending || isOffline}
              >
                {pending ? "Signing in..." : "Sign in"}
              </Button>
            </form>
          </div>

          <div className="text-[12px] text-[#6B655E]">
            Outpatient registration, billing, lab triage &amp; reporting
          </div>
        </div>

        {/* Right 55% — Deep surgical slate-teal architectural panel */}
        <div className="opd-login-texture relative hidden flex-col justify-between overflow-hidden bg-[#1F5C58] p-14 text-white lg:flex">
          <div className="flex items-center justify-between text-[12px] text-white/70">
            <span className="opd-mono">MINERAL &amp; PAPER · V2</span>
            <span className="opd-mono">IST · OPD + DIAGNOSTICS</span>
          </div>

          <div className="max-w-[460px] space-y-8">
            <h2 className="text-[30px] leading-[38px] font-medium tracking-[-0.02em] text-white">
              Calm, fast outpatient &amp; diagnostics desk — built for 10-hour shifts.
            </h2>

            {/* Non-interactive cotton-paper specimen preview card */}
            <div
              aria-hidden="true"
              className="rounded-[10px] border border-[#DDDAD0]/40 bg-[#FAF8F4] p-5 text-[#1C1917] shadow-[0_20px_48px_-16px_rgba(0,0,0,0.28)]"
            >
              <div className="flex items-start justify-between border-b border-[#E8E5DF] pb-3">
                <div>
                  <div className="text-[13px] font-semibold text-[#1C1917]">
                    OPD Desk
                  </div>
                  <div className="text-[11px] text-[#6B655E]">
                    Diagnostic &amp; Outpatient Report
                  </div>
                </div>
                <StatusDot tone="ok" label="Signed" className="text-[12px]" />
              </div>

              <div className="grid grid-cols-2 gap-y-1.5 border-b border-[#E8E5DF] py-3 text-[12px]">
                <div>
                  <span className="text-[#6B655E]">Token: </span>
                  <span className="opd-mono text-[#1C1917]">LAB-20261224-001</span>
                </div>
                <div className="text-right">
                  <span className="text-[#6B655E]">UHID: </span>
                  <span className="opd-mono text-[#1C1917]">OPD-2026-00001</span>
                </div>
                <div className="text-[#1C1917]">Complete Blood Count (CBC)</div>
                <div className="text-right tabular-nums text-[#57534E]">
                  Hb 14.2 g/dL
                </div>
              </div>

              <div className="flex items-center justify-between pt-3 text-[11px] text-[#57534E]">
                <span>MD Pathology</span>
                <span className="opd-mono">AMC-2019-04821</span>
              </div>
            </div>
          </div>

          <div className="text-[12px] text-white/65">
            Warm alabaster workspace · Zero glare · Keyboard-first triage
          </div>
        </div>
      </div>
    </div>
  );
}
