import { describe, expect, test } from "vitest";
import { convexTest } from "convex-test";
import { registerCore, sessionIdentity } from "@convex-dev/auth/test";
import { registerPassword } from "@convex-dev/auth/components/password/test";
import { registerUsername } from "@convex-dev/auth/components/username/test";
import schema from "../convex/schema";
import { api, internal } from "../convex/_generated/api";
import { toIstBusinessDate } from "../convex/lib/dates";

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

async function signIn(t: ReturnType<typeof createTestConvex>, username: string) {
  const result = await t.mutation(api.auth.signInWithUsernamePassword, {
    username,
    password: TEST_PASSWORD,
  });
  if (result.status !== "complete") {
    throw new Error(`Sign-in failed for ${username}`);
  }
  return t.withIdentity(sessionIdentity(result.tokens));
}

describe("Step 3 services, packages, billing, and cancellation", () => {
  test("seedCatalog is idempotent and seeds services and packages", async () => {
    const t = createTestConvex();
    await t.mutation(internal.seed.seedInitialUsers, { password: TEST_PASSWORD });

    const first = await t.mutation(internal.seed.seedCatalog, {});
    expect(first.servicesCreated).toBe(23);
    expect(first.packagesCreated).toBe(4);

    const second = await t.mutation(internal.seed.seedCatalog, {});
    expect(second).toEqual({
      servicesCreated: 0,
      servicesSkipped: 23,
      packagesCreated: 0,
      packagesSkipped: 4,
    });
  });

  test("enforces role permissions on catalog writes and billing", async () => {
    const t = createTestConvex();
    await t.mutation(internal.seed.seedInitialUsers, { password: TEST_PASSWORD });
    await t.mutation(internal.seed.seedCatalog, {});

    const admin = await signIn(t, "admin");
    const reception = await signIn(t, "reception");
    const lab = await signIn(t, "lab");
    const doctor = await signIn(t, "doctor");

    const services = await reception.query(api.services.listActive, {});
    const cbc = services.find((s) => s.code === "CBC")!;
    const { patientId } = await reception.mutation(api.patients.create, {
      fullName: "Rajesh Bora",
      mobile: "9864021455",
      ageYears: 42,
      gender: "male",
    });

    // Only admin can manage services/packages.
    for (const actor of [reception, lab, doctor]) {
      await expect(
        actor.mutation(api.services.upsertService, {
          code: "NEW-TEST",
          name: "New Test",
          department: "hematology",
          pricePaise: 25000,
          requiresReport: true,
        })
      ).rejects.toThrow(/FORBIDDEN/);
    }

    // Lab and doctor cannot create bills or list patient bills.
    for (const actor of [lab, doctor]) {
      await expect(
        actor.mutation(api.bills.create, {
          patientId,
          items: [{ kind: "service", serviceId: cbc._id, quantity: 1 }],
          paymentMode: "cash",
          receivedPaise: 35000,
          idempotencyKey: `forbid-${Math.random()}`,
        })
      ).rejects.toThrow(/FORBIDDEN/);
    }

    // Admin can upsert a service and bill.
    await admin.mutation(api.services.upsertService, {
      code: "VIT-D",
      name: "Vitamin D (25-OH)",
      department: "biochemistry",
      pricePaise: 90000,
      sampleType: "Serum (SST)",
      requiresReport: true,
    });

    const bill = await admin.mutation(api.bills.create, {
      patientId,
      items: [{ kind: "service", serviceId: cbc._id, quantity: 1 }],
      paymentMode: "upi",
      receivedPaise: 35000,
      idempotencyKey: "admin-bill-1",
    });
    expect(bill.billNo).toMatch(/^BILL-\d{8}-0001$/);
  });

  test("recomputes prices server-side, validates paise, discount approver, and idempotency", async () => {
    const t = createTestConvex();
    await t.mutation(internal.seed.seedInitialUsers, { password: TEST_PASSWORD });
    await t.mutation(internal.seed.seedCatalog, {});

    const reception = await signIn(t, "reception");
    const services = await reception.query(api.services.listActive, {});
    const opdGen = services.find((s) => s.code === "OPD-GEN")!;
    const cbc = services.find((s) => s.code === "CBC")!;
    const pkgs = await reception.query(api.packages.listActive, {});
    const fever = pkgs.find((p) => p.code === "PKG-FEVER")!;

    const { patientId } = await reception.mutation(api.patients.create, {
      fullName: "Rima Bora",
      mobile: "9864021455",
      ageYears: 38,
      gender: "female",
    });

    // Rejects non-integer / negative paise.
    await expect(
      reception.mutation(api.bills.create, {
        patientId,
        items: [{ kind: "service", serviceId: cbc._id, quantity: 1 }],
        paymentMode: "cash",
        receivedPaise: -100,
        idempotencyKey: "bad-neg",
      })
    ).rejects.toThrow(/valid non-negative amount/);

    await expect(
      reception.mutation(api.bills.create, {
        patientId,
        items: [{ kind: "service", serviceId: cbc._id, quantity: 1 }],
        paymentMode: "cash",
        receivedPaise: 100.5,
        idempotencyKey: "bad-float",
      })
    ).rejects.toThrow(/valid non-negative amount/);

    // Rejects discount > 0 without approver.
    await expect(
      reception.mutation(api.bills.create, {
        patientId,
        items: [{ kind: "service", serviceId: cbc._id, quantity: 1 }],
        billDiscountPaise: 5000,
        paymentMode: "cash",
        receivedPaise: 30000,
        idempotencyKey: "bad-disc",
      })
    ).rejects.toThrow(/approver/i);

    // Consult-only bill gets BILL-* and NO labNo.
    const consultBill = await reception.mutation(api.bills.create, {
      patientId,
      items: [{ kind: "service", serviceId: opdGen._id, quantity: 1 }],
      paymentMode: "cash",
      receivedPaise: 30000,
      idempotencyKey: "consult-1",
    });
    expect(consultBill.billNo).toMatch(/^BILL-\d{8}-0001$/);
    expect(consultBill.labNo).toBeUndefined();

    // Package + CBC bill computes strictly from server catalog (35000*2 + 110000 = 180000)
    // and generates LAB-YYYYMMDD-001.
    const labBill = await reception.mutation(api.bills.create, {
      patientId,
      items: [
        { kind: "service", serviceId: cbc._id, quantity: 2 },
        { kind: "package", packageId: fever._id, quantity: 1 },
      ],
      billDiscountPaise: 10000,
      discountApprover: "Dr. Vikram Sen",
      hideDiscountOnPrint: true,
      packagePrintMode: "itemized",
      paymentMode: "card",
      receivedPaise: 170000,
      idempotencyKey: "lab-idem-1",
    });
    expect(labBill.billNo).toMatch(/^BILL-\d{8}-0002$/);
    expect(labBill.labNo).toMatch(/^LAB-\d{8}-001$/);
    expect(labBill.replayed).toBe(false);

    // Idempotency replay returns identical billNo & labNo without burning sequences.
    const replay = await reception.mutation(api.bills.create, {
      patientId,
      items: [{ kind: "service", serviceId: cbc._id, quantity: 2 }],
      paymentMode: "card",
      receivedPaise: 70000,
      idempotencyKey: "lab-idem-1",
    });
    expect(replay.replayed).toBe(true);
    expect(replay.billId).toBe(labBill.billId);
    expect(replay.billNo).toBe(labBill.billNo);
    expect(replay.labNo).toBe(labBill.labNo);

    const saved = await reception.query(api.bills.getById, {
      billId: labBill.billId,
    });
    expect(saved?.grossPaise).toBe(180000);
    expect(saved?.discountPaise).toBe(10000);
    expect(saved?.netPaise).toBe(170000);
    expect(saved?.items[1].includedServices?.map((s) => s.code)).toEqual([
      "CBC",
      "LFT",
      "URINE-RE",
      "WIDAL",
    ]);
  });

  test("partial payment updates dues & dailyCounters; cancel reverses both and logs audit", async () => {
    const t = createTestConvex();
    await t.mutation(internal.seed.seedInitialUsers, { password: TEST_PASSWORD });
    await t.mutation(internal.seed.seedCatalog, {});

    const reception = await signIn(t, "reception");
    const admin = await signIn(t, "admin");
    const services = await reception.query(api.services.listActive, {});
    const usg = services.find((s) => s.code === "USG-ABD")!; // 120000 paise

    const { patientId } = await reception.mutation(api.patients.create, {
      fullName: "Pranab Kalita",
      mobile: "9435077812",
      ageYears: 64,
      gender: "male",
    });

    const created = await reception.mutation(api.bills.create, {
      patientId,
      items: [{ kind: "service", serviceId: usg._id, quantity: 1 }],
      paymentMode: "cash",
      receivedPaise: 50000,
      idempotencyKey: "partial-1",
    });

    const today = toIstBusinessDate();
    expect((await reception.query(api.patients.getById, { patientId }))?.duesPaise).toBe(
      70000
    );

    const counterBefore = await admin.query(api.bills.getDailyCounter, {
      businessDate: today,
    });
    expect(counterBefore?.billCount).toBe(1);
    expect(counterBefore?.netPaise).toBe(120000);
    expect(counterBefore?.collectedPaise).toBe(50000);
    expect(counterBefore?.duePaise).toBe(70000);
    expect(counterBefore?.byPaymentMode.cash).toBe(50000);

    // Rejects short cancel reason and stale version.
    await expect(
      reception.mutation(api.bills.cancel, {
        billId: created.billId,
        expectedVersion: 1,
        reason: "no",
      })
    ).rejects.toThrow(/5 characters/);

    await expect(
      reception.mutation(api.bills.cancel, {
        billId: created.billId,
        expectedVersion: 99,
        reason: "Entered wrong patient",
      })
    ).rejects.toThrow(/VERSION_CONFLICT/);

    // Soft-cancel reverses patient dues and dailyCounters and logs bill.cancelled.
    await reception.mutation(api.bills.cancel, {
      billId: created.billId,
      expectedVersion: 1,
      reason: "Entered wrong patient",
    });

    expect((await reception.query(api.patients.getById, { patientId }))?.duesPaise).toBe(
      0
    );
    const counterAfter = await admin.query(api.bills.getDailyCounter, {
      businessDate: today,
    });
    expect(counterAfter?.cancelledCount).toBe(1);
    expect(counterAfter?.netPaise).toBe(0);
    expect(counterAfter?.collectedPaise).toBe(0);
    expect(counterAfter?.duePaise).toBe(0);
    expect(counterAfter?.cancelledPaise).toBe(120000);
    expect(counterAfter?.byPaymentMode.cash).toBe(0);

    const cancelledBill = await reception.query(api.bills.getById, {
      billId: created.billId,
    });
    expect(cancelledBill?.status).toBe("cancelled");

    const logs = await admin.query(api.users.listAccountAuditLogs, {
      paginationOpts: { numItems: 20, cursor: null },
    });
    expect(logs.page.some((l) => l.action === "bill.cancelled")).toBe(true);
  });
});
