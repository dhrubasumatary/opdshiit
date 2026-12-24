import { useAuthActions } from "@convex-dev/auth/react";
import { NavLink, useNavigate } from "react-router";
import type { Id } from "../../convex/_generated/dataModel";
import { SCREEN_ACCESS, type AppRole } from "../../convex/lib/constants";
import { useIstToday } from "../lib/useIstToday";
import { cn } from "../lib/utils";
import { OfflineBanner } from "./OfflineBanner";
import { Button } from "./ui/button";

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
}> = [
  { to: "/front-desk", label: "Front desk", screen: "frontDesk" },
  { to: "/worklist", label: "Worklist", screen: "worklist" },
  { to: "/admin", label: "Admin", screen: "admin" },
];

export function AppShell({
  user,
  bleed = false,
  children,
}: {
  user: CurrentUser;
  bleed?: boolean;
  children: React.ReactNode;
}) {
  const { signOut } = useAuthActions();
  const navigate = useNavigate();
  const todayIst = useIstToday();
  const roleLabel = ROLE_LABELS[user.role];
  const hasRoleSuffix = user.name
    .trim()
    .toLowerCase()
    .endsWith(`(${roleLabel.toLowerCase()})`);

  const visibleNav = NAV_ITEMS.filter((item) =>
    (SCREEN_ACCESS[item.screen] as readonly AppRole[]).includes(user.role)
  );

  async function handleSignOut() {
    await signOut();
    navigate("/login", { replace: true });
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#F3F5F7]">
      <header className="sticky top-0 z-30 h-[48px] border-b border-[#DCE2E6] bg-white">
        <div className="mx-auto flex h-full max-w-[960px] items-center justify-between gap-4 px-5">
          <div className="flex h-full items-center gap-6">
            <span className="text-[15px] font-semibold tracking-tight text-[#111C21] whitespace-nowrap">
              OPD Desk
            </span>

            <nav className="flex h-full items-center gap-1" aria-label="Main navigation">
              {visibleNav.map(({ to, label }) => (
                <NavLink
                  key={to}
                  to={to}
                  className={({ isActive }) =>
                    cn(
                      "flex h-full items-center border-b-2 px-2.5 text-[14px] font-medium whitespace-nowrap transition-colors duration-[120ms]",
                      isActive
                        ? "border-[#0B5D6B] text-[#111C21]"
                        : "border-transparent text-[#43535B] hover:text-[#111C21]"
                    )
                  }
                >
                  {label}
                </NavLink>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-4">
            <span className="hidden tabular-nums text-[13px] text-[#64747C] md:inline whitespace-nowrap">
              {todayIst}
            </span>
            <span className="hidden text-[14px] text-[#111C21] sm:inline whitespace-nowrap">
              {user.name}
              {!hasRoleSuffix && (
                <>
                  {" "}
                  <span className="text-[#64747C]">({roleLabel})</span>
                </>
              )}
            </span>
            <Button variant="ghost" size="sm" onClick={handleSignOut}>
              Sign out
            </Button>
          </div>
        </div>
      </header>

      <OfflineBanner message="Offline — showing last loaded data. Changes are paused until connection returns." />

      <main
        className={
          bleed
            ? "w-full flex-1"
            : "mx-auto w-full max-w-[960px] flex-1 px-5 py-8"
        }
      >
        {children}
      </main>
    </div>
  );
}
