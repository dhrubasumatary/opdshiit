import { useState } from "react";
import { useAuthActions } from "@convex-dev/auth/react";
import {
  ClipboardList,
  LogOut,
  Menu,
  Microscope,
  Search,
  Settings2,
  X,
} from "lucide-react";
import { NavLink, useLocation, useNavigate } from "react-router";
import type { Id } from "../../convex/_generated/dataModel";
import { SCREEN_ACCESS, type AppRole } from "../../convex/lib/constants";
import { useIstToday } from "../lib/useIstToday";
import { cn } from "../lib/utils";
import { OfflineBanner } from "./OfflineBanner";
import { Keycap } from "./ui/status-dot";

export type CurrentUser = {
  _id: Id<"users">;
  name: string;
  username: string;
  role: AppRole;
  isActive: boolean;
  createdAt: number;
  updatedAt: number;
};

const ROLE_LABELS: Record<AppRole, string> = {
  admin: "Admin",
  reception: "Reception",
  lab: "Lab",
  doctor: "Doctor",
};

const NAV_ITEMS: ReadonlyArray<{
  to: string;
  label: string;
  screen: keyof typeof SCREEN_ACCESS;
  icon: typeof ClipboardList;
}> = [
  {
    to: "/front-desk",
    label: "Front desk",
    screen: "frontDesk",
    icon: ClipboardList,
  },
  {
    to: "/worklist",
    label: "Worklist",
    screen: "worklist",
    icon: Microscope,
  },
  {
    to: "/admin",
    label: "Admin",
    screen: "admin",
    icon: Settings2,
  },
];

function userInitials(name: string): string {
  const cleaned = name
    .replace(/\s*\([^)]+\)\s*$/, "")
    .replace(/^Dr\.\s+/i, "")
    .trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "ST";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function cleanDisplayName(name: string, roleLabel: string): string {
  const trimmed = name.trim();
  const suffix = `(${roleLabel})`;
  if (trimmed.toLowerCase().endsWith(suffix.toLowerCase())) {
    return trimmed.slice(0, -suffix.length).trim();
  }
  return trimmed;
}

export function AppShell({
  user,
  children,
}: {
  user: CurrentUser;
  bleed?: boolean;
  children: React.ReactNode;
}) {
  const { signOut } = useAuthActions();
  const navigate = useNavigate();
  const location = useLocation();
  const todayIst = useIstToday();
  const [mobileOpen, setMobileOpen] = useState(false);

  const roleLabel = ROLE_LABELS[user.role];
  const displayName = cleanDisplayName(user.name, roleLabel);

  const visibleNav = NAV_ITEMS.filter((item) =>
    (SCREEN_ACCESS[item.screen] as readonly AppRole[]).includes(user.role)
  );

  async function handleSignOut() {
    await signOut();
    navigate("/login", { replace: true });
  }

  function triggerQuickSearch() {
    setMobileOpen(false);
    const onFrontDesk = location.pathname.startsWith("/front-desk");
    const onWorklist = location.pathname.startsWith("/worklist");
    if (!onFrontDesk && !onWorklist) {
      const target = (SCREEN_ACCESS.frontDesk as readonly AppRole[]).includes(
        user.role
      )
        ? "/front-desk"
        : "/worklist";
      navigate(target);
      window.setTimeout(() => {
        window.dispatchEvent(new CustomEvent("opd:focus-search"));
      }, 60);
      return;
    }
    window.dispatchEvent(new CustomEvent("opd:focus-search"));
  }

  const hints = location.pathname.startsWith("/front-desk")
    ? [
        { key: "⌘K", label: "Find patient" },
        { key: "/", label: "Add test" },
        { key: "Ctrl+↵", label: "Create bill & print" },
      ]
    : location.pathname.startsWith("/worklist") ||
        location.pathname.startsWith("/result-entry")
      ? [
          { key: "⌘K", label: "Search queue" },
          { key: "Alt+J / K", label: "Step queue" },
          { key: "Tab", label: "Next cell" },
          { key: "Ctrl+↵", label: "Sign off & next" },
        ]
      : [
          { key: "⌘K", label: "Quick jump" },
          { key: "Esc", label: "Close dialog" },
        ];

  const railContent = (
    <div className="flex h-full flex-col justify-between bg-[#F8F7F4]">
      <div className="space-y-4 p-3.5">
        {/* Brand mark + IST date */}
        <div className="flex items-center justify-between px-1.5 pt-1">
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
            <div>
              <div className="text-[14px] leading-4 font-semibold tracking-tight text-[#1C1917]">
                OPD Desk
              </div>
              <div className="opd-mono mt-0.5 text-[11px] leading-3 text-[#6B655E]">
                {todayIst}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation"
            className="rounded-[5px] p-1 text-[#57534E] hover:bg-[#EAE7E1] lg:hidden cursor-pointer"
          >
            <X className="size-4" strokeWidth={1.6} />
          </button>
        </div>

        {/* Quick Search Trigger */}
        <button
          type="button"
          onClick={triggerQuickSearch}
          className="flex h-[34px] w-full items-center justify-between rounded-[7px] border border-[#E8E5DF] bg-[#F2F0EC] px-2.5 text-[13px] text-[#57534E] transition-colors duration-[130ms] hover:border-[#D4CFC6] hover:text-[#1C1917] cursor-pointer"
        >
          <span className="inline-flex items-center gap-2">
            <Search className="size-[14px] text-[#6B655E]" strokeWidth={1.6} />
            <span>Search…</span>
          </span>
          <Keycap className="h-[18px] text-[10px]">⌘K</Keycap>
        </button>

        {/* Role-scoped navigation */}
        <nav className="space-y-1 pt-1" aria-label="Main navigation">
          {visibleNav.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                cn(
                  "relative flex h-[36px] items-center gap-2.5 rounded-[7px] px-2.5 text-[14px] font-medium transition-all duration-[130ms] ease-[cubic-bezier(0.2,0,0,1)]",
                  isActive
                    ? "border border-[#E8E5DF] bg-white text-[#1C1917] shadow-[0_1px_2px_rgba(28,25,23,0.04)]"
                    : "border border-transparent text-[#57534E] hover:bg-[#F2F0EC] hover:text-[#1C1917]"
                )
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute top-1.5 bottom-1.5 left-0 w-[2.5px] rounded-r bg-[#1F5C58]"
                    />
                  )}
                  <Icon
                    className={cn(
                      "size-[16px] shrink-0",
                      isActive ? "text-[#1F5C58]" : "text-[#6B655E]"
                    )}
                    strokeWidth={1.6}
                  />
                  <span>{label}</span>
                </>
              )}
            </NavLink>
          ))}
        </nav>
      </div>

      {/* Staff Footer */}
      <div className="border-t border-[#E8E5DF] p-3.5">
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-[#EDF4F3] text-[11px] font-semibold text-[#1F5C58]">
              {userInitials(displayName)}
            </div>
            <div className="min-w-0">
              <div className="truncate text-[13px] leading-4 font-medium text-[#1C1917]">
                {displayName}
              </div>
              <div className="truncate text-[12px] leading-4 text-[#6B655E]">
                {roleLabel}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleSignOut()}
            title="Sign out"
            aria-label="Sign out"
            className="rounded-[6px] p-1.5 text-[#57534E] transition-colors duration-[130ms] hover:bg-[#EAE7E1] hover:text-[#1C1917] cursor-pointer"
          >
            <LogOut className="size-[15px]" strokeWidth={1.6} />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex h-screen w-full overflow-hidden bg-[#F8F7F4]">
      {/* Desktop fixed 232px left rail */}
      <aside className="hidden w-[232px] shrink-0 border-r border-[#E8E5DF] lg:block">
        {railContent}
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#1C1917]/30"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-50 h-full w-[232px] border-r border-[#E8E5DF] bg-[#F8F7F4]">
            {railContent}
          </aside>
        </div>
      )}

      {/* Right full-bleed workspace + quiet 32px hint bar */}
      <div className="flex min-w-0 flex-1 flex-col bg-white">
        {/* Compact mobile bar */}
        <header className="flex h-[48px] shrink-0 items-center justify-between border-b border-[#E8E5DF] bg-[#F8F7F4] px-4 lg:hidden">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
              className="rounded-[5px] p-1.5 text-[#57534E] hover:bg-[#EAE7E1] cursor-pointer"
            >
              <Menu className="size-4" strokeWidth={1.6} />
            </button>
            <span className="text-[14px] font-semibold text-[#1C1917]">
              OPD Desk
            </span>
          </div>
          <button
            type="button"
            onClick={triggerQuickSearch}
            aria-label="Search"
            className="rounded-[5px] p-1.5 text-[#57534E] hover:bg-[#EAE7E1] cursor-pointer"
          >
            <Search className="size-4" strokeWidth={1.6} />
          </button>
        </header>

        <OfflineBanner message="Offline — showing last loaded data. Changes are paused until connection returns." />

        <main className="min-h-0 flex-1 overflow-y-auto bg-white">
          <div className="mx-auto h-full w-full max-w-[1440px]">
            {children}
          </div>
        </main>

        {/* Quiet 32px bottom contextual keyboard-hint bar */}
        <footer className="hidden h-[32px] shrink-0 items-center justify-between border-t border-[#E8E5DF] bg-[#F8F7F4] px-5 text-[12px] text-[#6B655E] sm:flex">
          <div className="flex items-center gap-4">
            {hints.map((hint) => (
              <span key={hint.key} className="inline-flex items-center gap-1.5">
                <Keycap className="h-[18px] text-[10px]">{hint.key}</Keycap>
                <span>{hint.label}</span>
              </span>
            ))}
          </div>
          <span className="opd-mono text-[11px] text-[#6B655E]">IST · {todayIst}</span>
        </footer>
      </div>
    </div>
  );
}
