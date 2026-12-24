import { paginationOptsValidator } from "convex/server";
import { ConvexError, v } from "convex/values";
import { internalMutation, mutation, query } from "./_generated/server";
import { recordAuditLog } from "./lib/audit";
import {
  createStaffAccount,
  revokeAllUserSessions,
  setStaffPassword,
} from "./lib/accounts";
import { requireDoctorForSignOff, requireRole, requireUser } from "./lib/auth";
import { SCREEN_ACCESS } from "./lib/constants";
import { userRoleValidator } from "./schema";

const userSummaryValidator = v.object({
  _id: v.id("users"),
  name: v.string(),
  username: v.string(),
  role: userRoleValidator,
  isActive: v.boolean(),
  createdAt: v.number(),
  updatedAt: v.number(),
});

/**
 * Required callback signature for Convex Auth v2 usernamePassword method.
 * Public signup is disabled, so this must never create an account.
 */
export const createUser = internalMutation({
  args: {
    method: v.object({
      name: v.literal("usernamePassword"),
      profile: v.object({}),
    }),
  },
  returns: v.id("users"),
  handler: async () => {
    throw new ConvexError("SIGNUP_DISABLED");
  },
});

/**
 * Runs inside the sign-in transaction. Throwing rolls back session creation,
 * preventing deactivated users from signing in.
 */
export const onSignIn = internalMutation({
  args: {
    method: v.object({
      name: v.literal("usernamePassword"),
      profile: v.object({}),
    }),
    userId: v.id("users"),
  },
  returns: v.null(),
  handler: async (ctx, { userId }) => {
    const user = await ctx.db.get("users", userId);
    if (user === null || !user.isActive) {
      throw new ConvexError("ACCOUNT_INACTIVE");
    }
    return null;
  },
});

/**
 * Returns the currently signed-in active user profile, or `null` when unauthenticated.
 * Throws `ACCOUNT_INACTIVE` if a session belongs to a deactivated user.
 */
export const me = query({
  args: {},
  returns: v.union(userSummaryValidator, v.null()),
  handler: async (ctx) => {
    try {
      const user = await requireUser(ctx);
      return {
        _id: user._id,
        name: user.name,
        username: user.username,
        role: user.role,
        isActive: user.isActive,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
      };
    } catch (error) {
      if (error instanceof ConvexError && error.data === "UNAUTHENTICATED") {
        return null;
      }
      throw error;
    }
  },
});

/**
 * Role-checked probe queries for Step 1 screens (used by UI shells and tests).
 */
export const getScreenContext = query({
  args: {
    screen: v.union(
      v.literal("frontDesk"),
      v.literal("worklist"),
      v.literal("resultEntry"),
      v.literal("admin")
    ),
  },
  returns: v.object({
    screen: v.string(),
    userName: v.string(),
    role: userRoleValidator,
    canSignOff: v.boolean(),
  }),
  handler: async (ctx, { screen }) => {
    const user = await requireRole(ctx, SCREEN_ACCESS[screen]);
    return {
      screen,
      userName: user.name,
      role: user.role,
      canSignOff: user.role === "doctor",
    };
  },
});

/**
 * Guard probe demonstrating doctor-only sign-off permission (even admins cannot sign off).
 */
export const checkCanSignOff = query({
  args: {},
  returns: v.object({
    allowed: v.literal(true),
    doctorName: v.string(),
  }),
  handler: async (ctx) => {
    const doctor = await requireDoctorForSignOff(ctx);
    return {
      allowed: true as const,
      doctorName: doctor.name,
    };
  },
});

/**
 * Admin-only paginated list of staff users (no unbounded `.collect()`).
 */
export const listStaff = query({
  args: {
    paginationOpts: paginationOptsValidator,
    role: v.optional(userRoleValidator),
    isActive: v.optional(v.boolean()),
  },
  handler: async (ctx, { paginationOpts, role, isActive }) => {
    await requireRole(ctx, ["admin"]);

    if (role !== undefined && isActive !== undefined) {
      return await ctx.db
        .query("users")
        .withIndex("by_role_isActive", (q) =>
          q.eq("role", role).eq("isActive", isActive)
        )
        .order("desc")
        .paginate(paginationOpts);
    }
    if (role !== undefined) {
      return await ctx.db
        .query("users")
        .withIndex("by_role", (q) => q.eq("role", role))
        .order("desc")
        .paginate(paginationOpts);
    }
    if (isActive !== undefined) {
      return await ctx.db
        .query("users")
        .withIndex("by_isActive", (q) => q.eq("isActive", isActive))
        .order("desc")
        .paginate(paginationOpts);
    }

    return await ctx.db.query("users").order("desc").paginate(paginationOpts);
  },
});

/**
 * Admin-only paginated audit trail for account changes.
 */
export const listAccountAuditLogs = query({
  args: {
    paginationOpts: paginationOptsValidator,
  },
  handler: async (ctx, { paginationOpts }) => {
    await requireRole(ctx, ["admin"]);
    return await ctx.db
      .query("auditLogs")
      .withIndex("by_createdAt")
      .order("desc")
      .paginate(paginationOpts);
  },
});

/**
 * Admin-only: create a new staff account.
 */
export const createStaff = mutation({
  args: {
    name: v.string(),
    username: v.string(),
    password: v.string(),
    role: userRoleValidator,
    qualification: v.optional(v.string()),
    registrationNo: v.optional(v.string()),
  },
  returns: v.id("users"),
  handler: async (ctx, args) => {
    const actor = await requireRole(ctx, ["admin"]);
    return await createStaffAccount(ctx, {
      name: args.name,
      username: args.username,
      password: args.password,
      role: args.role,
      qualification: args.qualification,
      registrationNo: args.registrationNo,
      actorUserId: actor._id,
      actorName: actor.name,
      via: "admin_ui",
    });
  },
});

/**
 * Admin-only: update doctor credentials printed on signed reports.
 */
export const updateStaffCredentials = mutation({
  args: {
    userId: v.id("users"),
    qualification: v.optional(v.string()),
    registrationNo: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, { userId, qualification, registrationNo }) => {
    const actor = await requireRole(ctx, ["admin"]);
    const target = await ctx.db.get("users", userId);
    if (target === null) {
      throw new ConvexError("USER_NOT_FOUND");
    }
    if (target.role !== "doctor") {
      throw new ConvexError("ONLY_DOCTOR_CREDENTIALS");
    }

    const nextQualification = qualification?.trim() || undefined;
    const nextRegistrationNo = registrationNo?.trim() || undefined;
    await ctx.db.patch("users", userId, {
      qualification: nextQualification,
      registrationNo: nextRegistrationNo,
      updatedAt: Date.now(),
    });

    await recordAuditLog(ctx, {
      actorUserId: actor._id,
      actorName: actor.name,
      action: "user.credentials_updated",
      targetTable: "users",
      targetId: userId,
      summary: `Updated credentials for "${target.username}"`,
      metadata: {
        username: target.username,
        role: target.role,
        via: "admin_ui",
      },
    });

    return null;
  },
});

/**
 * Admin-only: deactivate or reactivate a staff account.
 * Deactivation immediately revokes all active sessions for that user.
 */
export const setStaffActive = mutation({
  args: {
    userId: v.id("users"),
    isActive: v.boolean(),
  },
  returns: v.object({
    revokedSessions: v.number(),
  }),
  handler: async (ctx, { userId, isActive }) => {
    const actor = await requireRole(ctx, ["admin"]);
    const target = await ctx.db.get("users", userId);
    if (target === null) {
      throw new ConvexError("USER_NOT_FOUND");
    }
    if (userId === actor._id && !isActive) {
      throw new ConvexError("CANNOT_DEACTIVATE_SELF");
    }
    if (target.isActive === isActive) {
      return { revokedSessions: 0 };
    }

    await ctx.db.patch("users", userId, {
      isActive,
      updatedAt: Date.now(),
    });

    const revokedSessions = isActive
      ? 0
      : await revokeAllUserSessions(ctx, userId);

    await recordAuditLog(ctx, {
      actorUserId: actor._id,
      actorName: actor.name,
      action: isActive ? "user.reactivated" : "user.deactivated",
      targetTable: "users",
      targetId: userId,
      summary: isActive
        ? `Reactivated account "${target.username}"`
        : `Deactivated account "${target.username}" (revoked ${revokedSessions} session${revokedSessions === 1 ? "" : "s"})`,
      metadata: {
        username: target.username,
        role: target.role,
        isActive,
        via: "admin_ui",
      },
    });

    return { revokedSessions };
  },
});

/**
 * Admin-only: reset a staff user's password and revoke all existing sessions.
 */
export const resetStaffPassword = mutation({
  args: {
    userId: v.id("users"),
    newPassword: v.string(),
  },
  returns: v.object({
    revokedSessions: v.number(),
  }),
  handler: async (ctx, { userId, newPassword }) => {
    const actor = await requireRole(ctx, ["admin"]);
    const target = await ctx.db.get("users", userId);
    if (target === null) {
      throw new ConvexError("USER_NOT_FOUND");
    }

    await setStaffPassword(ctx, userId, newPassword);
    await ctx.db.patch("users", userId, {
      updatedAt: Date.now(),
    });

    const revokedSessions = await revokeAllUserSessions(ctx, userId);

    await recordAuditLog(ctx, {
      actorUserId: actor._id,
      actorName: actor.name,
      action: "user.password_reset",
      targetTable: "users",
      targetId: userId,
      summary: `Reset password for "${target.username}" (revoked ${revokedSessions} session${revokedSessions === 1 ? "" : "s"})`,
      metadata: {
        username: target.username,
        role: target.role,
        via: "admin_ui",
      },
    });

    return { revokedSessions };
  },
});
