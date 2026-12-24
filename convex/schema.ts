import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export const userRoleValidator = v.union(
  v.literal("admin"),
  v.literal("reception"),
  v.literal("lab"),
  v.literal("doctor")
);

export type UserRole = "admin" | "reception" | "lab" | "doctor";

export default defineSchema({
  users: defineTable({
    name: v.string(),
    username: v.string(),
    role: userRoleValidator,
    isActive: v.boolean(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_username", ["username"])
    .index("by_role", ["role"])
    .index("by_isActive", ["isActive"])
    .index("by_role_isActive", ["role", "isActive"]),

  auditLogs: defineTable({
    actorUserId: v.optional(v.id("users")),
    actorName: v.string(),
    action: v.string(),
    targetTable: v.string(),
    targetId: v.string(),
    summary: v.string(),
    metadata: v.optional(
      v.object({
        username: v.optional(v.string()),
        role: v.optional(v.string()),
        previousRole: v.optional(v.string()),
        isActive: v.optional(v.boolean()),
        via: v.optional(v.string()),
      })
    ),
    createdAt: v.number(),
  })
    .index("by_createdAt", ["createdAt"])
    .index("by_target", ["targetTable", "targetId", "createdAt"]),
});
