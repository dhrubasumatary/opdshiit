import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export const userRoleValidator = v.union(
  v.literal("admin"),
  v.literal("reception"),
  v.literal("lab"),
  v.literal("doctor")
);

export type UserRole = "admin" | "reception" | "lab" | "doctor";

export const patientGenderValidator = v.union(
  v.literal("male"),
  v.literal("female"),
  v.literal("other")
);

export type PatientGender = "male" | "female" | "other";

export default defineSchema({
  // ---- Step 1: Staff & Audit ----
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
        uhid: v.optional(v.string()),
      })
    ),
    createdAt: v.number(),
  })
    .index("by_createdAt", ["createdAt"])
    .index("by_target", ["targetTable", "targetId", "createdAt"]),

  // ---- Step 2: Atomic Sequences (UHID now; bill/lab in Step 3+) ----
  sequences: defineTable({
    scopeKey: v.string(), // e.g. "UHID:2026"
    value: v.number(),
    updatedAt: v.number(),
  }).index("by_scopeKey", ["scopeKey"]),

  // ---- Step 2: Patients (shared family mobile allowed) ----
  patients: defineTable({
    uhid: v.string(), // Generated server-side: OPD-YYYY-NNNNN
    title: v.optional(v.string()),
    fullName: v.string(),
    mobile: v.string(), // 10-digit Indian mobile, NOT unique (family sharing)
    secondMobile: v.optional(v.string()),
    dob: v.optional(v.string()), // YYYY-MM-DD
    ageYears: v.number(),
    ageMonths: v.optional(v.number()),
    ageDays: v.optional(v.number()),
    gender: patientGenderValidator,
    category: v.string(), // Default "GENERAL"
    doctor: v.optional(v.string()),
    referredBy: v.string(), // Default "SELF"
    address: v.optional(v.string()),
    cityDistrict: v.optional(v.string()),
    state: v.string(), // Default "ASSAM"
    pinCode: v.optional(v.string()),
    nextOfKin: v.optional(v.string()),
    relation: v.optional(v.string()),
    duesPaise: v.number(), // Integer paise >= 0 (updated in Step 3 billing)
    searchText: v.string(), // Normalized `${uhid} ${fullName} ${mobile}`
    isActive: v.boolean(),
    registeredDate: v.string(), // IST YYYY-MM-DD
    version: v.number(), // Optimistic lock
    idempotencyKey: v.optional(v.string()),
    createdBy: v.id("users"),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_uhid", ["uhid"])
    .index("by_mobile", ["mobile", "isActive"])
    .index("by_registeredDate", ["registeredDate", "createdAt"])
    .index("by_idempotencyKey", ["idempotencyKey"])
    .searchIndex("search_patients", {
      searchField: "searchText",
      filterFields: ["isActive"],
    }),
});
