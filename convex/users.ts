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
  qualification: v.optional(v.string()),
  registrationNo: v.optional(v.string()),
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
        qualification: user.qualification,
        registrationNo: user.registrationNo,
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
 * Admin-only lightweight setup checklist status (bounded indexed reads, unaffected by UI filters).
 */
export const getSetupStatus = query({
  args: {},
  returns: v.object({
    hasMultipleStaff: v.boolean(),
    hasDoctorWithCreds: v.boolean(),
    hasActiveService: v.boolean(),
    hasConfiguredFacility: v.boolean(),
    firstDoctorMissingCredsId: v.union(v.id("users"), v.null()),
  }),
  handler: async (ctx) => {
    await requireRole(ctx, ["admin"]);
    const [activeStaff, activeDoctors, activeService, facilityDoc] =
      await Promise.all([
        ctx.db
          .query("users")
          .withIndex("by_isActive", (q) => q.eq("isActive", true))
          .take(2),
        ctx.db
          .query("users")
          .withIndex("by_role_isActive", (q) =>
            q.eq("role", "doctor").eq("isActive", true)
          )
          .take(10),
        ctx.db
          .query("services")
          .withIndex("by_active_sort", (q) => q.eq("isActive", true))
          .take(1),
        ctx.db
          .query("facilitySettings")
          .withIndex("by_key", (q) => q.eq("key", "default"))
          .unique(),
      ]);

    const doctorWithCreds = activeDoctors.some(
      (d) => Boolean(d.qualification?.trim() && d.registrationNo?.trim())
    );
    const firstMissing =
      activeDoctors.find(
        (d) => !d.qualification?.trim() || !d.registrationNo?.trim()
      ) ?? null;

    return {
      hasMultipleStaff: activeStaff.length >= 2,
      hasDoctorWithCreds: doctorWithCreds,
      hasActiveService: activeService.length > 0,
      hasConfiguredFacility: facilityDoc !== null,
      firstDoctorMissingCredsId: firstMissing ? firstMissing._id : null,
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
 * Admin-only paginated audit trail with optional substring filter.
 */
export const listAccountAuditLogs = query({
  args: {
    paginationOpts: paginationOptsValidator,
    search: v.optional(v.string()),
  },
  handler: async (ctx, { paginationOpts, search }) => {
    await requireRole(ctx, ["admin"]);
    const trimmed = search?.trim().toLowerCase() ?? "";
    if (!trimmed) {
      return await ctx.db
        .query("auditLogs")
        .withIndex("by_createdAt")
        .order("desc")
        .paginate(paginationOpts);
    }
    const recent = await ctx.db
      .query("auditLogs")
      .withIndex("by_createdAt")
      .order("desc")
      .take(200);
    const filtered = recent.filter(
      (entry) =>
        entry.actorName.toLowerCase().includes(trimmed) ||
        entry.action.toLowerCase().includes(trimmed) ||
        entry.summary.toLowerCase().includes(trimmed)
    );
    return {
      page: filtered,
      isDone: true,
      continueCursor: "",
    };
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
 * Admin-only: update a staff user's display name.
 */
export const updateStaffName = mutation({
  args: {
    userId: v.id("users"),
    name: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, { userId, name }) => {
    const actor = await requireRole(ctx, ["admin"]);
    const trimmed = name.trim();
    if (trimmed.length < 2) {
      throw new ConvexError("Name must be at least 2 characters.");
    }
    const target = await ctx.db.get("users", userId);
    if (target === null) {
      throw new ConvexError("USER_NOT_FOUND");
    }
    await ctx.db.patch("users", userId, {
      name: trimmed,
      updatedAt: Date.now(),
    });
    await recordAuditLog(ctx, {
      actorUserId: actor._id,
      actorName: actor.name,
      action: "user.name_updated",
      targetTable: "users",
      targetId: userId,
      summary: `Updated display name for "${target.username}" to "${trimmed}"`,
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
