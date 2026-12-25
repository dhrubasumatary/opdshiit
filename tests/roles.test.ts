import { describe, expect, test } from "vitest";
import { convexTest } from "convex-test";
import { registerCore, sessionIdentity } from "@convex-dev/auth/test";
import { registerPassword } from "@convex-dev/auth/components/password/test";
import { registerUsername } from "@convex-dev/auth/components/username/test";
import schema from "../convex/schema";
import { api, internal } from "../convex/_generated/api";

const modules = import.meta.glob([
  "../convex/**/*.ts",
  "!../convex/**/*.test.ts",
]);

function createTestConvex() {
  const t = convexTest(schema, modules);
  registerCore(t);
  registerUsername(t);
  registerPassword(t);
  return t;
}

const TEST_SEED_PASSWORD = "OpdTest!Password#92";
const TEST_STAFF_PASSWORD = "StaffUser!Pass#44";
const TEST_RESET_PASSWORD = "ResetPass!New#88";

async function seedAndSignIn(
  t: ReturnType<typeof createTestConvex>,
  username: string,
  password = TEST_SEED_PASSWORD
) {
  const result = await t.mutation(api.auth.signInWithUsernamePassword, {
    username,
    password,
  });
  expect(result.status).toBe("complete");
  if (result.status !== "complete") {
    throw new Error(`Sign-in failed for ${username}`);
  }
  return t.withIdentity(sessionIdentity(result.tokens));
}

describe("Step 1 auth, seeding, and role checks", () => {
  test("does not expose public open signup", () => {
    expect("signUpWithUsernamePassword" in api.auth).toBe(false);
  });

  test("seed requires a password, enforces min length 8, and is idempotent", async () => {
    const t = createTestConvex();

    await expect(t.mutation(internal.seed.seedInitialUsers, {})).rejects.toThrow(
      /Missing password/
    );
    await expect(
      t.mutation(internal.seed.seedInitialUsers, { password: "short7!" })
    ).rejects.toThrow(/at least 8 characters/);

    const first = await t.mutation(internal.seed.seedInitialUsers, {
      password: TEST_SEED_PASSWORD,
    });
    expect(first).toEqual([
      { username: "admin", role: "admin", status: "created" },
      { username: "reception", role: "reception", status: "created" },
      { username: "lab", role: "lab", status: "created" },
      { username: "doctor", role: "doctor", status: "created" },
    ]);

    const second = await t.mutation(internal.seed.seedInitialUsers, {
      password: TEST_SEED_PASSWORD,
    });
    expect(second.every((entry) => entry.status === "skipped")).toBe(true);

    const admin = await seedAndSignIn(t, "admin");
    const logs = await admin.query(api.users.listAccountAuditLogs, {
      paginationOpts: { numItems: 20, cursor: null },
    });
    expect(logs.page.length).toBe(4);
    expect(logs.page.every((log) => log.action === "user.created")).toBe(true);
  });

  test("unauthenticated callers are rejected on protected functions", async () => {
    const t = createTestConvex();

    expect(await t.query(api.users.me, {})).toBeNull();
    await expect(
      t.query(api.users.getScreenContext, { screen: "frontDesk" })
    ).rejects.toThrow(/UNAUTHENTICATED/);
    await expect(
      t.query(api.users.listStaff, {
        paginationOpts: { numItems: 10, cursor: null },
      })
    ).rejects.toThrow(/UNAUTHENTICATED/);
    await expect(t.query(api.users.checkCanSignOff, {})).rejects.toThrow(
      /UNAUTHENTICATED/
    );
    await expect(
      t.mutation(api.users.createStaff, {
        name: "Unauthorized Staff",
        username: "unauth.staff",
        password: TEST_STAFF_PASSWORD,
        role: "reception",
      })
    ).rejects.toThrow(/UNAUTHENTICATED/);
  });

  test("enforces role matrix across screens and doctor-only sign-off", async () => {
    const t = createTestConvex();
    await t.mutation(internal.seed.seedInitialUsers, {
      password: TEST_SEED_PASSWORD,
    });

    const admin = await seedAndSignIn(t, "admin");
    const reception = await seedAndSignIn(t, "reception");
    const lab = await seedAndSignIn(t, "lab");
    const doctor = await seedAndSignIn(t, "doctor");

    // Admin can view all screens, but CANNOT sign off.
    for (const screen of ["frontDesk", "worklist", "resultEntry", "admin"] as const) {
      const res = await admin.query(api.users.getScreenContext, { screen });
      expect(res.role).toBe("admin");
      expect(res.canSignOff).toBe(false);
    }
    await expect(admin.query(api.users.checkCanSignOff, {})).rejects.toThrow(
      /FORBIDDEN/
    );

    // Reception: frontDesk only.
    await expect(
      reception.query(api.users.getScreenContext, { screen: "frontDesk" })
    ).resolves.toMatchObject({ role: "reception", canSignOff: false });
    await expect(
      reception.query(api.users.getScreenContext, { screen: "worklist" })
    ).rejects.toThrow(/FORBIDDEN/);
    await expect(
      reception.query(api.users.getScreenContext, { screen: "resultEntry" })
    ).rejects.toThrow(/FORBIDDEN/);
    await expect(
      reception.query(api.users.getScreenContext, { screen: "admin" })
    ).rejects.toThrow(/FORBIDDEN/);
    await expect(reception.query(api.users.checkCanSignOff, {})).rejects.toThrow(
      /FORBIDDEN/
    );

    // Lab: worklist + resultEntry, cannot sign off or open admin/frontDesk.
    await expect(
      lab.query(api.users.getScreenContext, { screen: "worklist" })
    ).resolves.toMatchObject({ role: "lab", canSignOff: false });
    await expect(
      lab.query(api.users.getScreenContext, { screen: "resultEntry" })
    ).resolves.toMatchObject({ role: "lab", canSignOff: false });
    await expect(
      lab.query(api.users.getScreenContext, { screen: "frontDesk" })
    ).rejects.toThrow(/FORBIDDEN/);
    await expect(
      lab.query(api.users.getScreenContext, { screen: "admin" })
    ).rejects.toThrow(/FORBIDDEN/);
    await expect(lab.query(api.users.checkCanSignOff, {})).rejects.toThrow(
      /FORBIDDEN/
    );

    // Doctor: worklist + resultEntry + sign-off, cannot open admin/frontDesk.
    await expect(
      doctor.query(api.users.getScreenContext, { screen: "worklist" })
    ).resolves.toMatchObject({ role: "doctor", canSignOff: true });
    await expect(
      doctor.query(api.users.getScreenContext, { screen: "resultEntry" })
    ).resolves.toMatchObject({ role: "doctor", canSignOff: true });
    await expect(doctor.query(api.users.checkCanSignOff, {})).resolves.toMatchObject({
      allowed: true,
    });
    await expect(
      doctor.query(api.users.getScreenContext, { screen: "frontDesk" })
    ).rejects.toThrow(/FORBIDDEN/);
    await expect(
      doctor.query(api.users.getScreenContext, { screen: "admin" })
    ).rejects.toThrow(/FORBIDDEN/);
  });

  test("only admin can create staff, and non-admins cannot manage accounts", async () => {
    const t = createTestConvex();
    await t.mutation(internal.seed.seedInitialUsers, {
      password: TEST_SEED_PASSWORD,
    });

    const admin = await seedAndSignIn(t, "admin");
    const reception = await seedAndSignIn(t, "reception");
    const lab = await seedAndSignIn(t, "lab");
    const doctor = await seedAndSignIn(t, "doctor");

    for (const actor of [reception, lab, doctor]) {
      await expect(
        actor.query(api.users.listStaff, {
          paginationOpts: { numItems: 10, cursor: null },
        })
      ).rejects.toThrow(/FORBIDDEN/);
      await expect(
        actor.mutation(api.users.createStaff, {
          name: "New Person",
          username: "new.person",
          password: TEST_STAFF_PASSWORD,
          role: "lab",
        })
      ).rejects.toThrow(/FORBIDDEN/);
      await expect(
        actor.query(api.users.listAccountAuditLogs, {
          paginationOpts: { numItems: 10, cursor: null },
        })
      ).rejects.toThrow(/FORBIDDEN/);
    }

    const newUserId = await admin.mutation(api.users.createStaff, {
      name: "Kiran Gogoi",
      username: "kiran.lab",
      password: TEST_STAFF_PASSWORD,
      role: "lab",
    });

    // Duplicate username rejected.
    await expect(
      admin.mutation(api.users.createStaff, {
        name: "Duplicate User",
        username: "kiran.lab",
        password: TEST_STAFF_PASSWORD,
        role: "reception",
      })
    ).rejects.toThrow(/USERNAME_TAKEN/);

    const kiran = await seedAndSignIn(t, "kiran.lab", TEST_STAFF_PASSWORD);
    expect((await kiran.query(api.users.me, {}))?._id).toBe(newUserId);

    // Seeded doctor receives default MD Pathology / AMC-2019-04821 credentials and admin can update them.
    const staffPage = await admin.query(api.users.listStaff, {
      role: "doctor",
      paginationOpts: { numItems: 10, cursor: null },
    });
    expect(staffPage.page[0].qualification).toBe("MD Pathology");
    expect(staffPage.page[0].registrationNo).toBe("AMC-2019-04821");

    const newDocId = await admin.mutation(api.users.createStaff, {
      name: "Dr. Meera Nair",
      username: "meera.doc",
      password: TEST_STAFF_PASSWORD,
      role: "doctor",
      qualification: "MBBS, DNB Radiology",
      registrationNo: "AMC-2021-09123",
    });

    await expect(
      lab.mutation(api.users.updateStaffCredentials, {
        userId: newDocId,
        qualification: "Hacked",
      })
    ).rejects.toThrow(/FORBIDDEN/);

    await expect(
      admin.mutation(api.users.updateStaffCredentials, {
        userId: newUserId,
        qualification: "MD Pathology",
      })
    ).rejects.toThrow(/ONLY_DOCTOR_CREDENTIALS/);

    await admin.mutation(api.users.updateStaffCredentials, {
      userId: newDocId,
      qualification: "MD Radiodiagnosis",
      registrationNo: "AMC-2021-09124",
    });

    const updatedDoc = await t.run(async (ctx) => ctx.db.get("users", newDocId));
    expect(updatedDoc?.qualification).toBe("MD Radiodiagnosis");
    expect(updatedDoc?.registrationNo).toBe("AMC-2021-09124");

    // Re-running seed backfills missing doctor credentials on existing rows.
    await t.run(async (ctx) => {
      await ctx.db.patch("users", staffPage.page[0]._id, {
        qualification: undefined,
        registrationNo: undefined,
      });
    });
    await t.mutation(internal.seed.seedInitialUsers, {
      password: TEST_SEED_PASSWORD,
    });
    const backfilled = await t.run(async (ctx) =>
      ctx.db.get("users", staffPage.page[0]._id)
    );
    expect(backfilled?.qualification).toBe("MD Pathology");
    expect(backfilled?.registrationNo).toBe("AMC-2019-04821");

    // Admin can update display name and cleanupLegacyUserNames strips legacy "(Role)" suffixes.
    await admin.mutation(api.users.updateStaffName, {
      userId: newUserId,
      name: "Kiran Gogoi (Senior)",
    });
    const renamed = await t.run(async (ctx) => ctx.db.get("users", newUserId));
    expect(renamed?.name).toBe("Kiran Gogoi (Senior)");

    await t.run(async (ctx) => {
      await ctx.db.patch("users", newUserId, { name: "Kiran Gogoi (Lab)" });
    });
    const cleaned = await t.mutation(
      internal.seed.cleanupLegacyUserNames,
      {}
    );
    expect(cleaned.updated).toBeGreaterThanOrEqual(1);
    const afterClean = await t.run(async (ctx) =>
      ctx.db.get("users", newUserId)
    );
    expect(afterClean?.name).toBe("Kiran Gogoi");

    // Audit log search narrows results by actor/action/summary.
    const searched = await admin.query(api.users.listAccountAuditLogs, {
      search: "user.name_updated",
      paginationOpts: { numItems: 20, cursor: null },
    });
    expect(searched.page.length).toBeGreaterThanOrEqual(1);
    expect(
      searched.page.every((entry) => entry.action === "user.name_updated")
    ).toBe(true);
  });

  test("deactivation blocks active sessions immediately and prevents sign-in", async () => {
    const t = createTestConvex();
    await t.mutation(internal.seed.seedInitialUsers, {
      password: TEST_SEED_PASSWORD,
    });

    const admin = await seedAndSignIn(t, "admin");
    const adminProfile = await admin.query(api.users.me, {});
    expect(adminProfile).not.toBeNull();

    // Admin cannot deactivate themselves.
    await expect(
      admin.mutation(api.users.setStaffActive, {
        userId: adminProfile!._id,
        isActive: false,
      })
    ).rejects.toThrow(/CANNOT_DEACTIVATE_SELF/);

    const lab = await seedAndSignIn(t, "lab");
    const labProfile = await lab.query(api.users.me, {});
    expect(labProfile).not.toBeNull();

    const deactivation = await admin.mutation(api.users.setStaffActive, {
      userId: labProfile!._id,
      isActive: false,
    });
    expect(deactivation.revokedSessions).toBe(1);

    // Existing session is immediately revoked.
    expect(await lab.query(api.users.me, {})).toBeNull();
    await expect(
      lab.query(api.users.getScreenContext, { screen: "worklist" })
    ).rejects.toThrow(/UNAUTHENTICATED/);

    // Signing in again is rejected while inactive.
    await expect(
      t.mutation(api.auth.signInWithUsernamePassword, {
        username: "lab",
        password: TEST_SEED_PASSWORD,
      })
    ).rejects.toThrow(/ACCOUNT_INACTIVE/);

    // Even if a session were still valid when isActive is flipped directly, guard blocks it.
    const doctor = await seedAndSignIn(t, "doctor");
    const doctorProfile = await doctor.query(api.users.me, {});
    await t.run(async (ctx) => {
      await ctx.db.patch("users", doctorProfile!._id, { isActive: false });
    });
    await expect(doctor.query(api.users.checkCanSignOff, {})).rejects.toThrow(
      /ACCOUNT_INACTIVE/
    );

    // Reactivating allows sign-in again.
    await admin.mutation(api.users.setStaffActive, {
      userId: labProfile!._id,
      isActive: true,
    });
    const labAgain = await seedAndSignIn(t, "lab");
    expect((await labAgain.query(api.users.me, {}))?.username).toBe("lab");
  });

  test("password reset revokes active sessions and replaces credentials", async () => {
    const t = createTestConvex();
    await t.mutation(internal.seed.seedInitialUsers, {
      password: TEST_SEED_PASSWORD,
    });

    const admin = await seedAndSignIn(t, "admin");
    const reception = await seedAndSignIn(t, "reception");
    const receptionProfile = await reception.query(api.users.me, {});
    expect(receptionProfile).not.toBeNull();

    const reset = await admin.mutation(api.users.resetStaffPassword, {
      userId: receptionProfile!._id,
      newPassword: TEST_RESET_PASSWORD,
    });
    expect(reset.revokedSessions).toBe(1);

    // Existing session revoked immediately.
    expect(await reception.query(api.users.me, {})).toBeNull();

    // Old password rejected, new password works.
    const oldAttempt = await t.mutation(api.auth.signInWithUsernamePassword, {
      username: "reception",
      password: TEST_SEED_PASSWORD,
    });
    expect(oldAttempt.status).toBe("error");

    const receptionAgain = await seedAndSignIn(
      t,
      "reception",
      TEST_RESET_PASSWORD
    );
    expect((await receptionAgain.query(api.users.me, {}))?.username).toBe(
      "reception"
    );

    const logs = await admin.query(api.users.listAccountAuditLogs, {
      paginationOpts: { numItems: 20, cursor: null },
    });
    expect(logs.page.some((log) => log.action === "user.password_reset")).toBe(
      true
    );
  });

  test("getSetupStatus is admin-only and tracks real setup completeness", async () => {
    const t = createTestConvex();
    await t.mutation(internal.seed.seedInitialUsers, {
      password: TEST_SEED_PASSWORD,
    });

    const admin = await seedAndSignIn(t, "admin");
    const reception = await seedAndSignIn(t, "reception");
    const lab = await seedAndSignIn(t, "lab");
    const doctor = await seedAndSignIn(t, "doctor");

    for (const actor of [reception, lab, doctor]) {
      await expect(actor.query(api.users.getSetupStatus, {})).rejects.toThrow(
        /FORBIDDEN/
      );
    }

    // Initially: multiple staff & seeded doctor creds exist; no services or facility configured yet.
    const initial = await admin.query(api.users.getSetupStatus, {});
    expect(initial.hasMultipleStaff).toBe(true);
    expect(initial.hasDoctorWithCreds).toBe(true);
    expect(initial.hasActiveService).toBe(false);
    expect(initial.hasConfiguredFacility).toBe(false);
    expect(initial.firstDoctorMissingCredsId).toBeNull();

    // Missing doctor credentials surfaces the doctor's ID for the Setup popover.
    const doctorDoc = await doctor.query(api.users.me, {});
    await t.run(async (ctx) => {
      await ctx.db.patch("users", doctorDoc!._id, {
        qualification: undefined,
        registrationNo: undefined,
      });
    });
    const missingCreds = await admin.query(api.users.getSetupStatus, {});
    expect(missingCreds.hasDoctorWithCreds).toBe(false);
    expect(missingCreds.firstDoctorMissingCredsId).toBe(doctorDoc!._id);
  });
});
