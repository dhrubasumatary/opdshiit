import { ConvexError } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import type { Doc } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { SIGN_OFF_ROLES, type AppRole } from "./constants";

type AuthCtx = QueryCtx | MutationCtx;

/**
 * Ensures the caller has a live session and an active staff profile.
 * Always called inside public queries and mutations (Rule 1).
 */
export async function requireUser(ctx: AuthCtx): Promise<Doc<"users">> {
  const userId = await getAuthUserId(ctx);
  if (userId === null) {
    throw new ConvexError("UNAUTHENTICATED");
  }
  const user = await ctx.db.get("users", userId);
  if (user === null) {
    throw new ConvexError("UNAUTHENTICATED");
  }
  if (!user.isActive) {
    throw new ConvexError("ACCOUNT_INACTIVE");
  }
  return user;
}

/**
 * Ensures the caller is signed in, active, and holds one of `allowedRoles`.
 */
export async function requireRole(
  ctx: AuthCtx,
  allowedRoles: readonly AppRole[]
): Promise<Doc<"users">> {
  const user = await requireUser(ctx);
  if (!allowedRoles.includes(user.role)) {
    throw new ConvexError("FORBIDDEN");
  }
  return user;
}

/**
 * Enforces that only active doctors can sign off reports (never admins or other roles).
 */
export async function requireDoctorForSignOff(
  ctx: AuthCtx
): Promise<Doc<"users">> {
  return requireRole(ctx, SIGN_OFF_ROLES);
}
