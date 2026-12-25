import { paginationOptsValidator } from "convex/server";
import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { recordAuditLog } from "./lib/audit";
import { requireRole } from "./lib/auth";
import { assertNonNegativePaise } from "./lib/money";

const ALL_STAFF_ROLES = ["reception", "lab", "doctor", "admin"] as const;

function normalizeCode(raw: string): string {
  const code = raw.trim().toUpperCase();
  if (!/^[A-Z0-9-]{2,24}$/.test(code)) {
    throw new ConvexError(
      "Package code must be 2–24 characters (letters, numbers, hyphens)."
    );
  }
  return code;
}

export const listActive = query({
  args: {},
  handler: async (ctx) => {
    await requireRole(ctx, ALL_STAFF_ROLES);
    const pkgs = await ctx.db
      .query("packages")
      .withIndex("by_active", (q) => q.eq("isActive", true))
      .take(100);

    return await Promise.all(
      pkgs.map(async (pkg) => {
        const docs = await Promise.all(
          pkg.serviceIds.map((id) => ctx.db.get("services", id))
        );
        const includedServices = docs
          .filter((doc): doc is NonNullable<typeof doc> => doc !== null)
          .map((doc) => ({ _id: doc._id, code: doc.code, name: doc.name }));
        return {
          ...pkg,
          includedServices,
        };
      })
    );
  },
});

export const listAll = query({
  args: {
    paginationOpts: paginationOptsValidator,
  },
  handler: async (ctx, { paginationOpts }) => {
    await requireRole(ctx, ["admin"]);
    const pageResult = await ctx.db
      .query("packages")
      .order("desc")
      .paginate(paginationOpts);

    const page = await Promise.all(
      pageResult.page.map(async (pkg) => {
        const docs = await Promise.all(
          pkg.serviceIds.map((id) => ctx.db.get("services", id))
        );
        return {
          ...pkg,
          includedServices: docs
            .filter((doc): doc is NonNullable<typeof doc> => doc !== null)
            .map((doc) => ({ _id: doc._id, code: doc.code, name: doc.name })),
        };
      })
    );

    return {
      ...pageResult,
      page,
    };
  },
});

export const upsertPackage = mutation({
  args: {
    packageId: v.optional(v.id("packages")),
    expectedVersion: v.optional(v.number()),
    code: v.string(),
    alias: v.optional(v.string()),
    name: v.string(),
    serviceIds: v.array(v.id("services")),
    pricePaise: v.number(),
    isActive: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const actor = await requireRole(ctx, ["admin"]);
    const code = normalizeCode(args.code);
    const name = args.name.trim();
    if (name.length < 2) {
      throw new ConvexError("Package name must be at least 2 characters.");
    }
    if (args.serviceIds.length === 0) {
      throw new ConvexError("Include at least one service in the package.");
    }
    const pricePaise = assertNonNegativePaise(args.pricePaise, "pricePaise");
    const uniqueIds = Array.from(new Set(args.serviceIds));

    const serviceDocs = await Promise.all(
      uniqueIds.map((id) => ctx.db.get("services", id))
    );
    if (serviceDocs.some((doc) => doc === null)) {
      throw new ConvexError("SERVICE_NOT_FOUND");
    }
    if (serviceDocs.some((doc) => !doc!.isActive)) {
      throw new ConvexError("Cannot include an inactive service in a package.");
    }

    const byCode = await ctx.db
      .query("packages")
      .withIndex("by_code", (q) => q.eq("code", code))
      .unique();
    const alias = args.alias?.trim().toLowerCase() || undefined;
    const now = Date.now();

    if (args.packageId === undefined) {
      if (byCode !== null) {
        throw new ConvexError("PACKAGE_CODE_TAKEN");
      }
      const packageId = await ctx.db.insert("packages", {
        code,
        alias,
        name,
        serviceIds: uniqueIds,
        pricePaise,
        isActive: args.isActive ?? true,
        version: 1,
        updatedAt: now,
      });

      await recordAuditLog(ctx, {
        actorUserId: actor._id,
        actorName: actor.name,
        action: "package.created",
        targetTable: "packages",
        targetId: packageId,
        summary: `Created package ${code} (${name})`,
        metadata: {
          serviceCode: code,
          amountPaise: pricePaise,
          via: "admin_ui",
        },
      });

      return { packageId, version: 1 };
    }

    const existing = await ctx.db.get("packages", args.packageId);
    if (existing === null) {
      throw new ConvexError("PACKAGE_NOT_FOUND");
    }
    if (
      args.expectedVersion !== undefined &&
      existing.version !== args.expectedVersion
    ) {
      throw new ConvexError("VERSION_CONFLICT");
    }
    if (byCode !== null && byCode._id !== existing._id) {
      throw new ConvexError("PACKAGE_CODE_TAKEN");
    }

    const nextVersion = existing.version + 1;
    await ctx.db.patch("packages", existing._id, {
      code,
      alias,
      name,
      serviceIds: uniqueIds,
      pricePaise,
      isActive: args.isActive ?? existing.isActive,
      version: nextVersion,
      updatedAt: now,
    });

    await recordAuditLog(ctx, {
      actorUserId: actor._id,
      actorName: actor.name,
      action: "package.updated",
      targetTable: "packages",
      targetId: existing._id,
      summary: `Updated package ${code} (${name})`,
      metadata: {
        serviceCode: code,
        amountPaise: pricePaise,
        via: "admin_ui",
      },
    });

    return { packageId: existing._id, version: nextVersion };
  },
});

export const setPackageActive = mutation({
  args: {
    packageId: v.id("packages"),
    isActive: v.boolean(),
  },
  handler: async (ctx, { packageId, isActive }) => {
    const actor = await requireRole(ctx, ["admin"]);
    const existing = await ctx.db.get("packages", packageId);
    if (existing === null) {
      throw new ConvexError("PACKAGE_NOT_FOUND");
    }
    if (existing.isActive === isActive) {
      return { version: existing.version };
    }

    if (isActive) {
      const included = await Promise.all(
        existing.serviceIds.map((id) => ctx.db.get("services", id))
      );
      const inactiveService = included.find((s) => s === null || !s.isActive);
      if (inactiveService !== undefined) {
        throw new ConvexError(
          "Cannot activate a package containing inactive services."
        );
      }
    }

    const nextVersion = existing.version + 1;
    await ctx.db.patch("packages", packageId, {
      isActive,
      version: nextVersion,
      updatedAt: Date.now(),
    });

    await recordAuditLog(ctx, {
      actorUserId: actor._id,
      actorName: actor.name,
      action: isActive ? "package.activated" : "package.deactivated",
      targetTable: "packages",
      targetId: packageId,
      summary: `${isActive ? "Activated" : "Deactivated"} package ${existing.code}`,
      metadata: {
        serviceCode: existing.code,
        isActive,
        via: "admin_ui",
      },
    });

    return { version: nextVersion };
  },
});
