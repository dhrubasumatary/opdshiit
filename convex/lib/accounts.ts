import { ConvexError } from "convex/values";
import { components } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { recordAuditLog } from "./audit";
import {
  MIN_PASSWORD_LENGTH,
  normalizeAppUsername,
  validateAppPassword,
  validateAppUsername,
  type AppRole,
} from "./constants";

function formatAuthPasswordError(error: {
  error:
    | "PASSWORD_TOO_SHORT"
    | "PASSWORD_TOO_LONG"
    | "PASSWORD_HAS_SURROUNDING_WHITESPACE"
    | "PASSWORD_TOO_COMMON";
  minimumLength?: number;
  maximumLength?: number;
}): string {
  switch (error.error) {
    case "PASSWORD_TOO_SHORT":
      return `Password must be at least ${error.minimumLength ?? MIN_PASSWORD_LENGTH} characters.`;
    case "PASSWORD_TOO_LONG":
      return `Password must be ${error.maximumLength ?? 100} characters or fewer.`;
    case "PASSWORD_HAS_SURROUNDING_WHITESPACE":
      return "Password cannot start or end with spaces.";
    case "PASSWORD_TOO_COMMON":
      return "That password is too common. Choose a stronger password.";
  }
}

export async function revokeAllUserSessions(
  ctx: MutationCtx,
  userId: Id<"users">
): Promise<number> {
  const sessions = await ctx.runQuery(components.auth.public.listSessions, {
    userId,
  });
  if (sessions.length === 0) {
    return 0;
  }
  const revoked = await ctx.runMutation(components.auth.public.revokeSessions, {
    sessionIds: sessions.map((session) => session.sessionId),
  });
  return revoked.length;
}

export async function setStaffPassword(
  ctx: MutationCtx,
  userId: Id<"users">,
  password: string
): Promise<void> {
  const passwordError = validateAppPassword(password);
  if (passwordError !== null) {
    throw new ConvexError(passwordError);
  }
  const result = await ctx.runMutation(
    components.authPassword.public._internal_dangerous_setPassword,
    {
      userId,
      password,
      minimumLength: MIN_PASSWORD_LENGTH,
    }
  );
  if (!result.success) {
    throw new ConvexError(formatAuthPasswordError(result.userError));
  }
}

export async function createStaffAccount(
  ctx: MutationCtx,
  input: {
    name: string;
    username: string;
    password: string;
    role: AppRole;
    qualification?: string;
    registrationNo?: string;
    actorUserId?: Id<"users">;
    actorName: string;
    via?: string;
  }
): Promise<Id<"users">> {
  const trimmedName = input.name.trim();
  if (trimmedName.length < 2) {
    throw new ConvexError("Name must be at least 2 characters.");
  }

  const usernameError = validateAppUsername(input.username);
  if (usernameError !== null) {
    throw new ConvexError(usernameError);
  }
  const normalizedUsername = normalizeAppUsername(input.username);

  const passwordError = validateAppPassword(input.password);
  if (passwordError !== null) {
    throw new ConvexError(passwordError);
  }

  const existingProfile = await ctx.db
    .query("users")
    .withIndex("by_username", (q) => q.eq("username", normalizedUsername))
    .unique();
  if (existingProfile !== null) {
    throw new ConvexError("USERNAME_TAKEN");
  }

  const existingAuthUser = await ctx.runQuery(
    components.authUsername.public.getUserIdByUsername,
    { username: normalizedUsername }
  );
  if (existingAuthUser !== null) {
    throw new ConvexError("USERNAME_TAKEN");
  }

  const now = Date.now();
  const qualification = input.qualification?.trim() || undefined;
  const registrationNo = input.registrationNo?.trim() || undefined;
  const userId = await ctx.db.insert("users", {
    name: trimmedName,
    username: normalizedUsername,
    role: input.role,
    isActive: true,
    qualification,
    registrationNo,
    createdAt: now,
    updatedAt: now,
  });

  await ctx.runMutation(components.auth.public.markUserIdCreated, { userId });

  const setUsernameResult = await ctx.runMutation(
    components.authUsername.public.setUsername,
    {
      userId,
      username: normalizedUsername,
    }
  );
  if (!setUsernameResult.success) {
    throw new ConvexError(`USERNAME_${setUsernameResult.userError.error}`);
  }

  await setStaffPassword(ctx, userId, input.password);

  await recordAuditLog(ctx, {
    actorUserId: input.actorUserId,
    actorName: input.actorName,
    action: "user.created",
    targetTable: "users",
    targetId: userId,
    summary: `Created ${input.role} account "${normalizedUsername}" (${trimmedName})`,
    metadata: {
      username: normalizedUsername,
      role: input.role,
      isActive: true,
      via: input.via,
    },
  });

  return userId;
}
