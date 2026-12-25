import { createContext, useContext } from "react";
import type { Id } from "../../convex/_generated/dataModel";
import type { AppRole } from "../../convex/lib/constants";

export type SessionUser = {
  _id: Id<"users">;
  name: string;
  username: string;
  role: AppRole;
  isActive: boolean;
  qualification?: string;
  registrationNo?: string;
  createdAt: number;
  updatedAt: number;
};

export type SessionContextValue = {
  user: SessionUser;
  canQuery: boolean;
  signOutSafely: (redirectTo?: string) => Promise<void>;
};

export const SessionContext = createContext<SessionContextValue | null>(null);

export function useSession(): SessionContextValue {
  const ctx = useContext(SessionContext);
  if (!ctx) {
    throw new Error("useSession must be used inside a ProtectedRoute.");
  }
  return ctx;
}
