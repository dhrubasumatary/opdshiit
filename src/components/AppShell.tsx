import { useEffect, useState } from "react";
import { useQuery } from "convex/react";
import {
  ArrowRightLeft,
  ChevronsUpDown,
  ClipboardList,
  LogOut,
  Menu,
  Microscope,
  Search,
  Settings2,
} from "lucide-react";
import { LayoutGroup, motion } from "motion/react";
import { NavLink, useNavigate } from "react-router";
import { api } from "../../convex/_generated/api";
import {
  SCREEN_ACCESS,
  stripRoleSuffix,
  type AppRole,
} from "../../convex/lib/constants";
import { SPRING_THUMB } from "../lib/motion";
import { useSession, type SessionUser } from "../lib/session";
import { useConnectionStatus } from "../lib/useConnectionStatus";
import { useIstToday } from "../lib/useIstToday";
import { cn } from "../lib/utils";
import { BrandMark } from "./BrandMark";
import { CommandPalette } from "./CommandPalette";
import { GuidedTourController, TourGuideButton } from "./GuidedTour";
import { LiveIstClock } from "./LiveIstClock";
import { OfflineBanner } from "./OfflineBanner";
import { Avatar } from "./ui/avatar";
import { Button } from "./ui/button";
import { Kbd } from "./ui/kbd";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "./ui/popover";
import { Sheet, SheetContent, SheetTitle } from "./ui/sheet";
import { StatusDot } from "./ui/status-dot";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "./ui/tooltip";

const ROLE_LABELS: Record<AppRole, string> = {
  admin: "Admin",
  reception: "Reception",
  lab: "Lab",
  doctor: "Doctor",
};

const ROLE_ACCOUNTS: ReadonlyArray<{
  role: AppRole;
  username: string;
  label: string;
}> = [
  { role: "reception", username: "reception", label: "Reception" },
  { role: "lab", username: "lab", label: "Lab" },
  { role: "doctor", username: "doctor", label: "Doctor" },
  { role: "admin", username: "admin", label: "Admin" },
];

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

function isApplePlatform(): boolean {
  if (typeof navigator === "undefined") return false;
  const platform =
    (navigator as Navigator & { userAgentData?: { platform?: string } })
      .userAgentData?.platform ??
    navigator.platform ??
    navigator.userAgent;
  return /Mac|iPhone|iPad|iPod/i.test(platform);
}

function LiveConnectionDot() {
  const { status, retries } = useConnectionStatus();
  const tone =
    status === "live"
      ? "ok"
      : status === "syncing"
        ? "info"
        : status === "offline"
          ? "crit"
          : "warn";
  const label =
    status === "live"
      ? "Live sync connected"
      : status === "syncing"
        ? "Saving changes..."
        : status === "offline"
          ? "Offline"
          : retries > 1
            ? `Reconnecting (attempt ${retries})...`
            : "Connecting...";

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          role="status"
          aria-label={label}
          className="inline-flex size-4 shrink-0 items-center justify-center"
        >
          <StatusDot
            tone={tone}
            label=""
            dotOnly
            pulse={status === "syncing" || status === "connecting" || status === "reconnecting"}
          />
        </span>
      </TooltipTrigger>
      <TooltipContent side="bottom">{label}</TooltipContent>
    </Tooltip>
  );
}

function AccountPopover({
  displayName,
  role,
  roleLabel,
  onSwitchAccount,
  onSignOut,
}: {
  displayName: string;
  role: AppRole;
  roleLabel: string;
  onSwitchAccount: (username: string) => void;
  onSignOut: () => void;
}) {
  const [open, setOpen] = useState(false);
  const firstName = displayName.split(/\s+/)[0] || displayName;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          className="flex h-8 items-center gap-2 rounded-full px-1 pr-2.5 text-foreground hover:bg-glass-track"
        >
          <Avatar name={displayName} fallback="ST" tone="accent" />
          <span className="hidden items-center gap-1.5 sm:inline-flex">
            <span className="text-xs font-medium text-foreground">
              {firstName}
            </span>
            <span className="text-xs text-muted-foreground">{roleLabel}</span>
          </span>
          <ChevronsUpDown className="hidden size-3.5 text-muted-foreground sm:inline" />
        </Button>
      </PopoverTrigger>
      <PopoverContent side="bottom" align="end" className="w-56 rounded-2xl p-1.5">
        <div className="px-2.5 py-2">
          <div className="truncate text-sm font-semibold text-foreground">
            {displayName}
          </div>
          <div className="text-xs text-muted-foreground">{roleLabel}</div>
        </div>

        <div className="my-1 h-px bg-glass-divider" />

        <div className="space-y-0.5">
          <div className="px-2.5 py-1 text-xs text-muted-foreground">
            Switch account
          </div>
          {ROLE_ACCOUNTS.filter((acc) => acc.role !== role).map((acc) => (
            <Button
              key={acc.role}
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setOpen(false);
                onSwitchAccount(acc.username);
              }}
              className="w-full justify-between rounded-xl px-2.5 font-normal text-foreground"
            >
              <span>{acc.label}</span>
              <ArrowRightLeft className="size-3.5 text-muted-foreground" />
            </Button>
          ))}
        </div>

        <div className="my-1 h-px bg-glass-divider" />

        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => {
            setOpen(false);
            onSignOut();
          }}
          className="w-full justify-start gap-2 rounded-xl px-2.5 text-destructive-text hover:bg-destructive-bg hover:text-destructive-text"
        >
          <LogOut className="size-3.5" />
          Sign out
        </Button>
      </PopoverContent>
    </Popover>
  );
}

/**
 * Persistent single-window OS shell.
 * Fixed viewport (`lg:h-dvh lg:overflow-hidden`) with zero outer scroll slop on desktop,
 * smooth touch scrolling on `< lg`, live WebSocket dot, ticking IST clock, and cross-desk badges.
 */
export function AppShell({
  user,
  children,
}: {
  user: SessionUser;
  children: React.ReactNode;
}) {
  const { signOutSafely, canQuery } = useSession();
  const navigate = useNavigate();
  const todayIst = useIstToday();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);

  const isMac = isApplePlatform();
  const modKeyLabel = isMac ? "⌘K" : "Ctrl K";

  const roleLabel = ROLE_LABELS[user.role];
  const displayName = stripRoleSuffix(user.name);
  const visibleNav = NAV_ITEMS.filter((item) =>
    (SCREEN_ACCESS[item.screen] as readonly AppRole[]).includes(user.role)
  );
  const hasMultipleRoutes = visibleNav.length > 1;

  const pipeline = useQuery(
    api.orders.getPipelineSnapshot,
    canQuery ? { businessDate: todayIst } : "skip"
  );
  const duesCountData = useQuery(
    api.collection.getPendingDuesCount,
    canQuery && (user.role === "reception" || user.role === "admin")
      ? {}
      : "skip"
  );

  const worklistPending =
    pipeline ? pipeline.toCollect + pipeline.awaitingSign : 0;
  const openDuesCount = duesCountData?.count ?? 0;

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setMobileOpen(false);
        setPaletteOpen((open) => !open);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  return (
    <TooltipProvider delayDuration={150}>
      <div className="opd-ambient-canvas flex min-h-dvh w-full flex-col lg:h-dvh lg:overflow-hidden">
        <OfflineBanner message="Offline — changes paused until connected." />

        <header className="opd-glass-bar sticky top-0 z-30 w-full shrink-0">
          <div className="mx-auto flex h-14 w-full max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
            {/* Left brand mark + live dot + IST clock */}
            <div className="flex min-w-0 items-center gap-2.5">
              {hasMultipleRoutes && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  data-tour="admin-mobile-menu"
                  onClick={() => setMobileOpen(true)}
                  aria-label="Open navigation"
                  className="rounded-full lg:hidden"
                >
                  <Menu className="size-4" />
                </Button>
              )}
              <BrandMark size="sm" />
              <span className="whitespace-nowrap text-sm font-semibold tracking-tight text-foreground">
                OPD Desk
              </span>
              <LiveConnectionDot />
              <LiveIstClock className="hidden whitespace-nowrap text-xs text-muted-foreground tabular-nums md:inline" />
            </div>

            {/* Center floating segmented glass nav (Admin) OR quiet live desk chip (single-desk roles) */}
            {hasMultipleRoutes ? (
              <LayoutGroup id="top-nav-pill">
                <nav
                  aria-label="Main navigation"
                  data-tour="admin-nav-pill"
                  className="opd-glass-pill hidden h-10 items-center gap-0.5 rounded-full p-1 lg:inline-flex"
                >
                  {visibleNav.map((item) => {
                    const Icon = item.icon;
                    const navCount =
                      item.to === "/worklist"
                        ? worklistPending
                        : item.to === "/front-desk"
                          ? openDuesCount
                          : 0;
                    const navTone =
                      item.to === "/front-desk" ? "text-warning" : "text-primary";
                    return (
                      <NavLink
                        key={item.to}
                        to={item.to}
                        className={({ isActive }) =>
                          cn(
                            "relative inline-flex h-full items-center gap-1.5 rounded-full px-3.5 text-sm font-medium transition-colors duration-150",
                            isActive
                              ? "text-foreground"
                              : "text-secondary-foreground hover:text-foreground"
                          )
                        }
                      >
                        {({ isActive }) => (
                          <>
                            {isActive && (
                              <motion.span
                                layoutId="top-nav-active-lens"
                                transition={SPRING_THUMB}
                                aria-hidden="true"
                                className="opd-glass-thumb pointer-events-none absolute inset-0 rounded-full"
                              />
                            )}
                            <Icon
                              className={cn(
                                "relative z-10 size-3.5 shrink-0",
                                isActive ? "text-primary" : "text-muted-foreground"
                              )}
                            />
                            <span className="relative z-10 whitespace-nowrap">
                              {item.label}
                            </span>
                            {navCount > 0 && (
                              <span
                                className={cn(
                                  "relative z-10 rounded-full bg-glass-track px-1.5 text-xs font-semibold tabular-nums",
                                  navTone
                                )}
                              >
                                {navCount}
                              </span>
                            )}
                          </>
                        )}
                      </NavLink>
                    );
                  })}
                </nav>
              </LayoutGroup>
            ) : (
              <div className="hidden items-center gap-2 lg:flex">
                {user.role === "reception" && pipeline && pipeline.signedReady > 0 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => navigate("/front-desk?tab=yesterday")}
                    className="opd-glass-pill h-8 gap-1.5 rounded-full px-3 text-xs font-medium text-foreground"
                  >
                    <StatusDot tone="ok" label="" dotOnly />
                    <span className="tabular-nums">
                      {pipeline.signedReady} ready today
                    </span>
                  </Button>
                )}
                {user.role === "reception" && openDuesCount > 0 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => navigate("/front-desk?tab=dues")}
                    className="opd-glass-pill h-8 gap-1.5 rounded-full px-3 text-xs font-medium text-warning"
                  >
                    <StatusDot tone="warn" label="" dotOnly />
                    <span className="tabular-nums">
                      {openDuesCount}
                      {duesCountData?.capped ? "+" : ""} due
                    </span>
                  </Button>
                )}
                {user.role === "lab" && pipeline && pipeline.toCollect > 0 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => navigate("/worklist?filter=to_collect")}
                    className="opd-glass-pill h-8 gap-1.5 rounded-full px-3 text-xs font-medium text-warning"
                  >
                    <StatusDot tone="warn" label="" dotOnly />
                    <span className="tabular-nums">
                      {pipeline.toCollect} to collect
                    </span>
                  </Button>
                )}
                {user.role === "doctor" && pipeline && pipeline.awaitingSign > 0 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => navigate("/worklist?filter=to_sign")}
                    className="opd-glass-pill h-8 gap-1.5 rounded-full px-3 text-xs font-medium text-primary"
                  >
                    <StatusDot tone="info" label="" dotOnly />
                    <span className="tabular-nums">
                      {pipeline.awaitingSign} to sign
                    </span>
                  </Button>
                )}
              </div>
            )}

            {/* Right guide, search & account controls */}
            <div className="flex shrink-0 items-center gap-2">
              <TourGuideButton onClick={() => setTourOpen(true)} />

              <Button
                type="button"
                variant="ghost"
                onClick={() => setPaletteOpen(true)}
                aria-keyshortcuts="Control+K Meta+K"
                className="opd-glass-pill h-9 gap-2 rounded-full px-3 text-xs font-normal text-muted-foreground hover:text-foreground"
              >
                <Search className="size-3.5 shrink-0" />
                <span className="hidden sm:inline">Search</span>
                <Kbd className="hidden border-0 bg-glass-track md:inline-flex">
                  {modKeyLabel}
                </Kbd>
              </Button>

              <div className="opd-glass-pill inline-flex h-9 items-center rounded-full px-0.5">
                <AccountPopover
                  displayName={displayName}
                  role={user.role}
                  roleLabel={roleLabel}
                  onSwitchAccount={(username) =>
                    void signOutSafely(`/login?username=${encodeURIComponent(username)}`)
                  }
                  onSignOut={() => void signOutSafely("/login")}
                />
              </div>
            </div>
          </div>
        </header>

        {hasMultipleRoutes && (
          <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
            <SheetContent side="left" className="w-72 p-5">
              <SheetTitle className="mb-5 flex items-center gap-2.5 text-base font-semibold">
                <BrandMark size="sm" />
                <span>OPD Desk</span>
              </SheetTitle>
              <LayoutGroup id="mobile-nav">
                <nav aria-label="Mobile navigation" className="space-y-1">
                  {visibleNav.map((item) => {
                    const Icon = item.icon;
                    return (
                      <NavLink
                        key={item.to}
                        to={item.to}
                        onClick={() => setMobileOpen(false)}
                        className={({ isActive }) =>
                          cn(
                            "relative flex h-11 items-center gap-3 rounded-xl px-3.5 text-sm font-medium transition-colors",
                            isActive
                              ? "text-foreground"
                              : "text-secondary-foreground hover:bg-glass-track hover:text-foreground"
                          )
                        }
                      >
                        {({ isActive }) => (
                          <>
                            {isActive && (
                              <motion.span
                                layoutId="mobile-nav-pill"
                                transition={SPRING_THUMB}
                                aria-hidden="true"
                                className="opd-glass-thumb pointer-events-none absolute inset-0 rounded-xl"
                              />
                            )}
                            <Icon
                              className={cn(
                                "relative z-10 size-4",
                                isActive
                                  ? "text-primary"
                                  : "text-muted-foreground"
                              )}
                            />
                            <span className="relative z-10">{item.label}</span>
                          </>
                        )}
                      </NavLink>
                    );
                  })}
                </nav>
              </LayoutGroup>
            </SheetContent>
          </Sheet>
        )}

        <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col px-4 pt-3 pb-20 sm:px-6 lg:min-h-0 lg:overflow-hidden lg:pb-3">
          {children}
        </main>

        <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
        <GuidedTourController
          role={user.role}
          open={tourOpen}
          onOpenChange={setTourOpen}
          blocked={paletteOpen || mobileOpen}
        />
      </div>
    </TooltipProvider>
  );
}
