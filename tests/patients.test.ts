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

const TEST_PASSWORD = "OpdTest!Password#92";

function createTestConvex() {
  const t = convexTest(schema, modules);
  registerCore(t);
  registerUsername(t);
  registerPassword(t);
  return t;
}

async function seedAndSignIn(
  t: ReturnType<typeof createTestConvex>,
  username: string
) {
  const result = await t.mutation(api.auth.signInWithUsernamePassword, {
    username,
    password: TEST_PASSWORD,
  });
  if (result.status !== "complete") {
    throw new Error(`Sign-in failed for ${username}`);
  }
  return t.withIdentity(sessionIdentity(result.tokens));
}

describe("Step 2 patients, UHID sequences, and shared-phone family lookup", () => {
  test("enforces role permissions for patient create/update/list/search", async () => {
    const t = createTestConvex();
    await t.mutation(internal.seed.seedInitialUsers, { password: TEST_PASSWORD });

    const reception = await seedAndSignIn(t, "reception");
    const lab = await seedAndSignIn(t, "lab");
    const doctor = await seedAndSignIn(t, "doctor");
    const admin = await seedAndSignIn(t, "admin");

    // Unauthenticated rejected.
    await expect(t.query(api.patients.search, { term: "98640" })).rejects.toThrow(
      /UNAUTHENTICATED/
    );

    // Lab & doctor cannot register or listRecent.
    for (const actor of [lab, doctor]) {
      await expect(
        actor.mutation(api.patients.create, {
          fullName: "Blocked User",
          mobile: "9864011111",
          ageYears: 30,
          gender: "male",
        })
      ).rejects.toThrow(/FORBIDDEN/);
      await expect(
        actor.query(api.patients.listRecent, {
          paginationOpts: { numItems: 10, cursor: null },
        })
      ).rejects.toThrow(/FORBIDDEN/);
    }

    // Reception registers a patient.
    const created = await reception.mutation(api.patients.create, {
      fullName: "Rajesh Bora",
      mobile: "+91 98640 21455",
      ageYears: 42,
      gender: "male",
    });
    expect(created.uhid).toMatch(/^OPD-\d{4}-00001$/);

    // Lab & doctor CAN read/search.
    const foundByLab = await lab.query(api.patients.search, {
      term: created.uhid,
    });
    expect(foundByLab).toHaveLength(1);
    expect(foundByLab[0].fullName).toBe("Rajesh Bora");

    const foundByDoctor = await doctor.query(api.patients.getById, {
      patientId: created.patientId,
    });
    expect(foundByDoctor?.uhid).toBe(created.uhid);

    // Lab & doctor CANNOT update.
    await expect(
      lab.mutation(api.patients.update, {
        patientId: created.patientId,
        expectedVersion: 1,
        fullName: "Tampered Name",
        mobile: "9864021455",
        ageYears: 42,
        gender: "male",
      })
    ).rejects.toThrow(/FORBIDDEN/);

    // Admin can listRecent & update.
    const recent = await admin.query(api.patients.listRecent, {
      paginationOpts: { numItems: 10, cursor: null },
    });
    expect(recent.page).toHaveLength(1);
  });

  test("generates sequential UHIDs, supports idempotency, and shares mobiles across family", async () => {
    const t = createTestConvex();
    await t.mutation(internal.seed.seedInitialUsers, { password: TEST_PASSWORD });
    const reception = await seedAndSignIn(t, "reception");

    const first = await reception.mutation(api.patients.create, {
      fullName: "Rajesh Bora",
      mobile: "9864021455",
      ageYears: 42,
      gender: "male",
      idempotencyKey: "idem-rajesh-1",
    });
    expect(first.replayed).toBe(false);
    expect(first.uhid).toMatch(/^OPD-\d{4}-00001$/);

    // Replay returns same patient & does NOT burn sequence number.
    const replay = await reception.mutation(api.patients.create, {
      fullName: "Rajesh Bora",
      mobile: "9864021455",
      ageYears: 42,
      gender: "male",
      idempotencyKey: "idem-rajesh-1",
    });
    expect(replay.replayed).toBe(true);
    expect(replay.patientId).toBe(first.patientId);
    expect(replay.uhid).toBe(first.uhid);

    // Spouse shares same mobile number -> gets sequence 00002.
    const spouse = await reception.mutation(api.patients.create, {
      fullName: "Rima Bora",
      mobile: "09864021455",
      ageYears: 38,
      gender: "female",
      idempotencyKey: "idem-rima-1",
    });
    expect(spouse.uhid).toMatch(/^OPD-\d{4}-00002$/);

    // Mobile search and findByMobile return both family members.
    const byMobile = await reception.query(api.patients.search, {
      term: "98640 21455",
    });
    expect(byMobile).toHaveLength(2);
    expect(byMobile.map((p) => p.fullName).sort()).toEqual([
      "Rajesh Bora",
      "Rima Bora",
    ]);

    const family = await reception.query(api.patients.findByMobile, {
      mobile: "+919864021455",
    });
    expect(family).toHaveLength(2);

    // Default fields applied.
    const loaded = await reception.query(api.patients.getById, {
      patientId: first.patientId,
    });
    expect(loaded?.category).toBe("GENERAL");
    expect(loaded?.referredBy).toBe("SELF");
    expect(loaded?.state).toBe("ASSAM");
    expect(loaded?.duesPaise).toBe(0);
  });

  test("validates inputs, handles name/UHID search, optimistic locking, and audits edits", async () => {
    const t = createTestConvex();
    await t.mutation(internal.seed.seedInitialUsers, { password: TEST_PASSWORD });
    const reception = await seedAndSignIn(t, "reception");
    const admin = await seedAndSignIn(t, "admin");

    await expect(
      reception.mutation(api.patients.create, {
        fullName: "Bad Phone",
        mobile: "12345",
        ageYears: 20,
        gender: "female",
      })
    ).rejects.toThrow(/10-digit/);

    await expect(
      reception.mutation(api.patients.create, {
        fullName: "Zero Age",
        mobile: "9864012345",
        ageYears: 0,
        gender: "other",
      })
    ).rejects.toThrow(/valid age/);

    // Infant age in months is allowed.
    const infant = await reception.mutation(api.patients.create, {
      fullName: "Baby Kalita",
      mobile: "9435077812",
      ageYears: 0,
      ageMonths: 6,
      gender: "female",
    });

    // Update succeeds with matching version and increments version.
    const updated = await reception.mutation(api.patients.update, {
      patientId: infant.patientId,
      expectedVersion: 1,
      fullName: "Maya Kalita",
      mobile: "9435077812",
      ageYears: 0,
      ageMonths: 7,
      gender: "female",
      cityDistrict: "Jorhat",
    });
    expect(updated.version).toBe(2);

    // Stale version fails with VERSION_CONFLICT.
    await expect(
      reception.mutation(api.patients.update, {
        patientId: infant.patientId,
        expectedVersion: 1,
        fullName: "Stale Edit",
        mobile: "9435077812",
        ageYears: 0,
        ageMonths: 7,
        gender: "female",
      })
    ).rejects.toThrow(/VERSION_CONFLICT/);

    // Search index finds updated name.
    const byName = await reception.query(api.patients.search, { term: "Maya" });
    expect(byName).toHaveLength(1);
    expect(byName[0].cityDistrict).toBe("Jorhat");

    // Audit log records both patient.created and patient.updated.
    const logs = await admin.query(api.users.listAccountAuditLogs, {
      paginationOpts: { numItems: 20, cursor: null },
    });
    expect(logs.page.some((l) => l.action === "patient.created")).toBe(true);
    expect(logs.page.some((l) => l.action === "patient.updated")).toBe(true);
  });
});
