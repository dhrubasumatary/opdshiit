import { ConvexError, v } from "convex/values";
import { env, internalMutation } from "./_generated/server";
import { createStaffAccount } from "./lib/accounts";
import { type AppRole } from "./lib/constants";

const INITIAL_USERS: ReadonlyArray<{
  name: string;
  username: string;
  role: AppRole;
}> = [
  { name: "Ananya Das (Admin)", username: "admin", role: "admin" },
  { name: "Rahul Bora (Reception)", username: "reception", role: "reception" },
  { name: "Priya Kalita (Lab)", username: "lab", role: "lab" },
  { name: "Dr. Vikram Sen (Doctor)", username: "doctor", role: "doctor" },
];

/**
 * Seeds fake admin, reception, lab, and doctor users idempotently.
 * Password is read from the CLI argument `{ "password": "..." }` or
 * from the `SEED_USER_PASSWORD` Convex environment variable. Never hardcoded.
 *
 * Usage:
 *   npx convex run seed:seedInitialUsers '{"password":"<your-password>"}'
 * or after setting `npx convex env set SEED_USER_PASSWORD <your-password>`:
 *   npx convex run seed:seedInitialUsers '{}'
 */
export const seedInitialUsers = internalMutation({
  args: {
    password: v.optional(v.string()),
  },
  returns: v.array(
    v.object({
      username: v.string(),
      role: v.string(),
      status: v.union(v.literal("created"), v.literal("skipped")),
    })
  ),
  handler: async (ctx, args) => {
    const password = args.password ?? env.SEED_USER_PASSWORD;
    if (!password) {
      throw new ConvexError(
        "Missing password. Pass {\"password\":\"...\"} to npx convex run seed:seedInitialUsers or set SEED_USER_PASSWORD via npx convex env set."
      );
    }

    const results: Array<{
      username: string;
      role: string;
      status: "created" | "skipped";
    }> = [];

    for (const user of INITIAL_USERS) {
      const existing = await ctx.db
        .query("users")
        .withIndex("by_username", (q) => q.eq("username", user.username))
        .unique();

      if (existing !== null) {
        results.push({
          username: user.username,
          role: user.role,
          status: "skipped",
        });
        continue;
      }

      await createStaffAccount(ctx, {
        name: user.name,
        username: user.username,
        password,
        role: user.role,
        actorName: "System (seed)",
        via: "seed_script",
      });

      results.push({
        username: user.username,
        role: user.role,
        status: "created",
      });
    }

    return results;
  },
});
