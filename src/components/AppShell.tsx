import { useAuthActions } from "@convex-dev/auth/react";
import { ClipboardList, FileText, Hospital, LogOut, Shield, Users } from "lucide-react";
import { NavLink, useNavigate } from "react-router";
import type { Id } from "../../convex/_generated/dataModel";
import { SCREEN_ACCESS, type AppRole } from "../../convex/lib/constants";
import { getIstBusinessDate } from "../lib/format";
import { cn } from "../lib/utils";
import { Badge } from "./ui/badge";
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
  icon: typeof Users;
}> = [
  { to: "/front-desk", label: "Front desk", screen: "frontDesk", icon: Users },
  { to: "/worklist", label: "Worklist", screen: "worklist", icon: ClipboardList },
  { to: "/result-entry", label: "Result entry", screen: "resultEntry", icon: FileText },
  { to: "/admin", label: "Admin", screen: "admin", icon: Shield },
];

export function AppShell({
  user,
  children,
}: {
  user: CurrentUser;
  children: React.ReactNode;
}) {
  const { signOut } = useAuthActions();
  const navigate = useNavigate();

  const visibleNav = NAV_ITEMS.filter((item) =>
    (SCREEN_ACCESS[item.screen] as readonly AppRole[]).includes(user.role)
  );

  async function handleSignOut() {
    await signOut();
    navigate("/login", { replace: true });
  }

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="sticky top-0 z-30 border-b bg-card">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-5">
          <div className="flex items-center gap-6">
            <div className="flex items-center gap-2.5">
              <div className="flex size-8 items-center justify-center rounded-md bg-primary text-primary-foreground">
                <Hospital className="size-4" />
              </div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold tracking-tight">OPD Desk</span>
                <Badge variant="secondary" className="text-[11px]">
                  Prototype
                </Badge>
              </div>
            </div>

            <nav className="flex items-center gap-1" aria-label="Main navigation">
              {visibleNav.map(({ to, label, icon: Icon }) => (
                <NavLink
                  key={to}
                  to={to}
                  className={({ isActive }) =>
                    cn(
                      "inline-flex h-9 items-center gap-1.5 rounded-md px-3 text-sm font-medium transition-colors",
                      isActive
                        ? "bg-accent text-accent-foreground"
                        : "text-muted-foreground hover:bg-muted hover:text-foreground"
                    )
                  }
                >
                  <Icon className="size-4" />
                  {label}
                </NavLink>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden text-xs text-muted-foreground sm:inline">
              IST {getIstBusinessDate()}
            </span>
            <div className="flex items-center gap-2 border-l pl-3">
              <div className="text-right leading-tight">
                <div className="text-xs font-medium">{user.name}</div>
                <div className="text-[11px] text-muted-foreground">{user.username}</div>
              </div>
              <Badge variant={user.role === "doctor" ? "default" : "outline"}>
                {ROLE_LABELS[user.role]}
              </Badge>
            </div>
            <Button variant="ghost" size="sm" onClick={handleSignOut}>
              <LogOut className="size-4" />
              Sign out
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-5 py-6">{children}</main>
    </div>
  );
}
