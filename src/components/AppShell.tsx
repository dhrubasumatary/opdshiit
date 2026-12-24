import { useState } from "react";
import { useAuthActions } from "@convex-dev/auth/react";
import {
  ClipboardList,
  LogOut,
  Menu,
  Microscope,
  Search,
  Settings2,
} from "lucide-react";
import { NavLink, useLocation, useNavigate } from "react-router";
import type { Id } from "../../convex/_generated/dataModel";
import { SCREEN_ACCESS, type AppRole } from "../../convex/lib/constants";
import { getInitials } from "../lib/format";
import { useIstToday } from "../lib/useIstToday";
import { cn } from "../lib/utils";
import { OfflineBanner } from "./OfflineBanner";
import { Button } from "./ui/button";
import { Kbd } from "./ui/kbd";
import { Sheet, SheetContent } from "./ui/sheet";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "./ui/tooltip";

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

function cleanDisplayName(name: string, roleLabel: string): string {
  const trimmed = name.trim();
  const suffix = `(${roleLabel})`;
  if (trimmed.toLowerCase().endsWith(suffix.toLowerCase())) {
    return trimmed.slice(0, -suffix.length).trim();
  }
  return trimmed;
}

function isApplePlatform(): boolean {
  if (typeof navigator === "undefined") return false;
  const platform =
    (navigator as Navigator & { userAgentData?: { platform?: string } })
      .userAgentData?.platform ??
    navigator.platform ??
    navigator.userAgent;
  return /Mac|iPhone|iPad|iPod/i.test(platform);
}

export function AppShell({
  user,
  children,
}: {
  user: CurrentUser;
  children: React.ReactNode;
}) {
  const { signOut } = useAuthActions();
  const navigate = useNavigate();
  const location = useLocation();
  const todayIst = useIstToday();
  const [mobileOpen, setMobileOpen] = useState(false);

  const isMac = isApplePlatform();
  const modKeyLabel = isMac ? "⌘K" : "Ctrl K";
  const saveKeyLabel = isMac ? "⌘↵" : "Ctrl+↵";
  const collapseRail = location.pathname.startsWith("/worklist");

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
        { key: modKeyLabel, label: "Find patient" },
        { key: "/", label: "Add test" },
        { key: saveKeyLabel, label: "Create bill & print" },
      ]
    : location.pathname.startsWith("/worklist") ||
        location.pathname.startsWith("/result-entry")
      ? [
          { key: modKeyLabel, label: "Search queue" },
          { key: "Alt+J / K", label: "Step queue" },
          ...(user.role === "doctor"
            ? [
                { key: "Tab", label: "Next cell" },
                { key: saveKeyLabel, label: "Sign off & next" },
              ]
            : user.role === "lab"
              ? [
                  { key: "Tab", label: "Next cell" },
                  { key: saveKeyLabel, label: "Save draft" },
                ]
              : []),
        ]
      : [
          { key: modKeyLabel, label: "Quick jump" },
          { key: "Esc", label: "Close dialog" },
        ];

  function renderRailContent(collapsed: boolean) {
    return (
      <div className="flex h-full flex-col justify-between bg-background">
        <div className={cn("space-y-4", collapsed ? "p-2" : "p-3")}>
          <div
            className={cn(
              "flex h-10 items-center",
              collapsed ? "justify-center" : "gap-2.5 px-1"
            )}
          >
            <div
              aria-hidden="true"
              className="flex size-7 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground"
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
            {!collapsed && (
              <div className="min-w-0">
                <div className="whitespace-nowrap text-sm font-semibold leading-4 tracking-tight text-foreground">
                  OPD Desk
                </div>
                <div className="opd-mono mt-0.5 text-xs leading-4 text-muted-foreground">
                  {todayIst}
                </div>
              </div>
            )}
          </div>

          {collapsed ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="secondary"
                  size="icon"
                  onClick={triggerQuickSearch}
                  aria-label="Search"
                  className="mx-auto flex w-full"
                >
                  <Search className="size-4 text-muted-foreground" strokeWidth={1.6} />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="right">Search ({modKeyLabel})</TooltipContent>
            </Tooltip>
          ) : (
            <Button
              type="button"
              variant="secondary"
              onClick={triggerQuickSearch}
              aria-label="Search"
              className="w-full justify-between px-2.5 font-normal text-secondary-foreground"
            >
              <span className="inline-flex items-center gap-2">
                <Search className="size-4 text-muted-foreground" strokeWidth={1.6} />
                <span>Search…</span>
              </span>
              <Kbd>{modKeyLabel}</Kbd>
            </Button>
          )}

          <nav className="space-y-1" aria-label="Main navigation">
            {visibleNav.map(({ to, label, icon: Icon }) => {
              const link = (
                <NavLink
                  key={to}
                  to={to}
                  aria-label={collapsed ? label : undefined}
                  onClick={() => setMobileOpen(false)}
                  className={({ isActive }) =>
                    cn(
                      "flex h-9 items-center rounded-md text-sm font-medium transition-colors duration-150",
                      collapsed ? "justify-center px-0" : "gap-2.5 px-2.5",
                      isActive
                        ? "bg-card text-foreground shadow-xs ring-1 ring-border"
                        : "text-secondary-foreground hover:bg-muted hover:text-foreground"
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      <Icon
                        className={cn(
                          "size-4 shrink-0",
                          isActive ? "text-primary" : "text-muted-foreground"
                        )}
                        strokeWidth={1.6}
                      />
                      {!collapsed && <span>{label}</span>}
                    </>
                  )}
                </NavLink>
              );

              if (!collapsed) return link;
              return (
                <Tooltip key={to}>
                  <TooltipTrigger asChild>{link}</TooltipTrigger>
                  <TooltipContent side="right">{label}</TooltipContent>
                </Tooltip>
              );
            })}
          </nav>
        </div>

        <div
          className={cn(
            "border-t border-border",
            collapsed ? "flex flex-col items-center gap-2 p-2" : "p-3"
          )}
        >
          {collapsed ? (
            <>
              <Tooltip>
                <TooltipTrigger asChild>
                  <div className="flex size-8 items-center justify-center rounded-full bg-accent text-xs font-semibold text-primary">
                    {getInitials(displayName, "ST")}
                  </div>
                </TooltipTrigger>
                <TooltipContent side="right">
                  {displayName} ({roleLabel})
                </TooltipContent>
              </Tooltip>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => void handleSignOut()}
                    aria-label="Sign out"
                  >
                    <LogOut className="size-4" strokeWidth={1.6} />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="right">Sign out</TooltipContent>
              </Tooltip>
            </>
          ) : (
            <div className="flex items-center justify-between gap-2 px-1">
              <div className="flex min-w-0 items-center gap-2">
                <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-semibold text-primary">
                  {getInitials(displayName, "ST")}
                </div>
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium leading-4 text-foreground">
                    {displayName}
                  </div>
                  <div className="truncate text-xs leading-4 text-muted-foreground">
                    {roleLabel}
                  </div>
                </div>
              </div>

              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={() => void handleSignOut()}
                title="Sign out"
                aria-label="Sign out"
              >
                <LogOut className="size-4" strokeWidth={1.6} />
              </Button>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <TooltipProvider delayDuration={250}>
      <div className="flex h-dvh w-full overflow-hidden bg-background">
        <aside
          className={cn(
            "hidden shrink-0 border-r border-border transition-[width] duration-150 lg:block",
            collapseRail ? "w-14" : "w-52"
          )}
        >
          {renderRailContent(collapseRail)}
        </aside>

        <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
          <SheetContent side="left" className="p-0">
            {renderRailContent(false)}
          </SheetContent>
        </Sheet>

        <div className="flex min-w-0 flex-1 flex-col bg-card">
          <header className="flex h-14 shrink-0 items-center justify-between border-b border-border bg-background px-4 lg:hidden">
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={() => setMobileOpen(true)}
                aria-label="Open navigation"
              >
                <Menu className="size-4" strokeWidth={1.6} />
              </Button>
              <span className="text-sm font-semibold text-foreground">
                OPD Desk
              </span>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={triggerQuickSearch}
              aria-label="Search"
            >
              <Search className="size-4" strokeWidth={1.6} />
            </Button>
          </header>

          <OfflineBanner message="Offline — showing last loaded data. Changes are paused until connection returns." />

          <main className="min-h-0 flex-1 overflow-y-auto bg-card">
            <div className="mx-auto h-full w-full max-w-screen-2xl">
              {children}
            </div>
          </main>

          <footer className="hidden h-8 shrink-0 items-center border-t border-border bg-background px-5 text-xs text-muted-foreground sm:flex">
            <div className="flex items-center gap-4">
              {hints.map((hint) => (
                <span key={hint.key} className="inline-flex items-center gap-1.5">
                  <Kbd>{hint.key}</Kbd>
                  <span>{hint.label}</span>
                </span>
              ))}
            </div>
          </footer>
        </div>
      </div>
    </TooltipProvider>
  );
}
