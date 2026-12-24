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

describe("Step 4 orders spawning, unified worklist, and sample collection", () => {
  test("billing a package + test spawns expected orders sharing one labNo, and idempotency does not duplicate them", async () => {
    const t = createTestConvex();
    await t.mutation(internal.seed.seedInitialUsers, { password: TEST_PASSWORD });
    await t.mutation(internal.seed.seedCatalog, {});

    const reception = await signIn(t, "reception");
    const lab = await signIn(t, "lab");

    const services = await reception.query(api.services.listActive, {});
    const opdGen = services.find((s) => s.code === "OPD-GEN")!;
    const usg = services.find((s) => s.code === "USG-ABD")!;
    const pkgs = await reception.query(api.packages.listActive, {});
    const fever = pkgs.find((p) => p.code === "PKG-FEVER")!; // CBC, LFT, URINE-RE, WIDAL

    const { patientId } = await reception.mutation(api.patients.create, {
      fullName: "Rajesh Bora",
      mobile: "9864021455",
      ageYears: 42,
      gender: "male",
    });

    // Consult-only bill spawns zero orders.
    await reception.mutation(api.bills.create, {
      patientId,
      items: [{ kind: "service", serviceId: opdGen._id, quantity: 1 }],
      paymentMode: "cash",
      receivedPaise: 30000,
      idempotencyKey: "consult-only-orders",
    });

    // Package (4 reportable tests) + USG-ABD (1 reportable test) = 5 orders sharing 1 labNo.
    const created = await reception.mutation(api.bills.create, {
      patientId,
      items: [
        { kind: "package", packageId: fever._id, quantity: 1 },
        { kind: "service", serviceId: usg._id, quantity: 1 },
      ],
      paymentMode: "cash",
      receivedPaise: 230000,
      idempotencyKey: "lab-bundle-1",
    });
    expect(created.labNo).toBeDefined();

    // Replaying the same idempotencyKey MUST NOT spawn duplicate orders.
    const replay = await reception.mutation(api.bills.create, {
      patientId,
      items: [
        { kind: "package", packageId: fever._id, quantity: 1 },
        { kind: "service", serviceId: usg._id, quantity: 1 },
      ],
      paymentMode: "cash",
      receivedPaise: 230000,
      idempotencyKey: "lab-bundle-1",
    });
    expect(replay.replayed).toBe(true);

    const siblings = await lab.query(api.orders.listByLabNo, {
      labNo: created.labNo!,
    });
    expect(siblings).toHaveLength(5);
    expect(siblings.map((o) => o.serviceCode).sort()).toEqual([
      "CBC",
      "LFT",
      "URINE-RE",
      "USG-ABD",
      "WIDAL",
    ]);
    // Radiology orders skip phlebotomy and start as sample_collected; pathology starts pending_sample.
    expect(siblings.find((o) => o.serviceCode === "USG-ABD")?.status).toBe(
      "sample_collected"
    );
    expect(
      siblings
        .filter((o) => o.serviceCode !== "USG-ABD")
        .every((o) => o.status === "pending_sample")
    ).toBe(true);
    expect(siblings.every((o) => o.labNo === created.labNo)).toBe(true);

    // Worklist search supports exact Lab No, exact UHID, and patient name/mobile.
    const byLab = await lab.query(api.orders.searchWorklist, {
      term: created.labNo!,
    });
    expect(byLab).toHaveLength(5);
    const byName = await lab.query(api.orders.searchWorklist, { term: "Rajesh" });
    expect(byName.some((o) => o.labNo === created.labNo)).toBe(true);
    const byMobile = await lab.query(api.orders.searchWorklist, {
      term: "9864021455",
    });
    expect(byMobile).toHaveLength(5);

    const byTest = await lab.query(api.orders.searchWorklist, {
      term: "Ultrasound",
      businessDate: toIstBusinessDate(),
    });
    expect(byTest.some((o) => o.serviceCode === "USG-ABD")).toBe(true);

    // quantity > 1 spawns multiple reportable orders.
    const multiBill = await reception.mutation(api.bills.create, {
      patientId,
      items: [{ kind: "service", serviceId: usg._id, quantity: 2 }],
      paymentMode: "cash",
      receivedPaise: 240000,
      idempotencyKey: "qty-two-orders",
    });
    const multiOrders = await lab.query(api.orders.listByLabNo, {
      labNo: multiBill.labNo!,
    });
    expect(multiOrders).toHaveLength(2);
    expect(multiOrders.every((o) => o.status === "sample_collected")).toBe(true);
  });

  test("reception is blocked from worklist queries and sample collection", async () => {
    const t = createTestConvex();
    await t.mutation(internal.seed.seedInitialUsers, { password: TEST_PASSWORD });
    await t.mutation(internal.seed.seedCatalog, {});

    const reception = await signIn(t, "reception");
    const lab = await signIn(t, "lab");
    const doctor = await signIn(t, "doctor");
    const services = await reception.query(api.services.listActive, {});
    const cbc = services.find((s) => s.code === "CBC")!;
    const { patientId } = await reception.mutation(api.patients.create, {
      fullName: "Rima Bora",
      mobile: "9864021455",
      ageYears: 38,
      gender: "female",
    });
    const bill = await reception.mutation(api.bills.create, {
      patientId,
      items: [{ kind: "service", serviceId: cbc._id, quantity: 1 }],
      paymentMode: "cash",
      receivedPaise: 35000,
      idempotencyKey: "role-check-bill",
    });
    const [order] = await lab.query(api.orders.listByLabNo, { labNo: bill.labNo! });
    const today = toIstBusinessDate();

    await expect(
      reception.query(api.orders.listWorklist, {
        businessDate: today,
        paginationOpts: { numItems: 20, cursor: null },
      })
    ).rejects.toThrow(/FORBIDDEN/);

    await expect(
      reception.query(api.orders.listByLabNo, { labNo: bill.labNo! })
    ).rejects.toThrow(/FORBIDDEN/);

    await expect(
      reception.mutation(api.orders.collectSample, {
        orderId: order._id,
        expectedVersion: 1,
      })
    ).rejects.toThrow(/FORBIDDEN/);

    // Doctor can view worklist, cannot collect blood/pathology samples,
    // but can start legacy pending_sample radiology/procedure orders.
    const docList = await doctor.query(api.orders.listWorklist, {
      businessDate: today,
      paginationOpts: { numItems: 20, cursor: null },
    });
    expect(docList.page).toHaveLength(1);
    await expect(
      doctor.mutation(api.orders.collectSample, {
        orderId: order._id,
        expectedVersion: 1,
      })
    ).rejects.toThrow(/FORBIDDEN/);

    const usgService = services.find((s) => s.code === "USG-ABD")!;
    const radBill = await reception.mutation(api.bills.create, {
      patientId,
      items: [{ kind: "service", serviceId: usgService._id, quantity: 1 }],
      paymentMode: "cash",
      receivedPaise: 120000,
      idempotencyKey: "rad-doc-start",
    });
    const [radOrder] = await doctor.query(api.orders.listByLabNo, {
      labNo: radBill.labNo!,
    });
    expect(radOrder.status).toBe("sample_collected");

    // Simulate a legacy pending_sample radiology row and verify doctor can start it.
    await t.run(async (ctx) => {
      await ctx.db.patch("orders", radOrder._id, {
        status: "pending_sample",
        version: 1,
      });
    });
    const started = await doctor.mutation(api.orders.collectSample, {
      orderId: radOrder._id,
      expectedVersion: 1,
    });
    expect(started.version).toBe(2);
  });

  test("collectSample & collectLabSamples transition status, enforce version/state, and audit", async () => {
    const t = createTestConvex();
    await t.mutation(internal.seed.seedInitialUsers, { password: TEST_PASSWORD });
    await t.mutation(internal.seed.seedCatalog, {});

    const reception = await signIn(t, "reception");
    const lab = await signIn(t, "lab");
    const admin = await signIn(t, "admin");

    const services = await reception.query(api.services.listActive, {});
    const cbc = services.find((s) => s.code === "CBC")!;
    const lft = services.find((s) => s.code === "LFT")!;
    const { patientId } = await reception.mutation(api.patients.create, {
      fullName: "Pranab Kalita",
      mobile: "9435077812",
      ageYears: 64,
      gender: "male",
    });

    const bill = await reception.mutation(api.bills.create, {
      patientId,
      items: [
        { kind: "service", serviceId: cbc._id, quantity: 1 },
        { kind: "service", serviceId: lft._id, quantity: 1 },
      ],
      paymentMode: "cash",
      receivedPaise: 100000,
      idempotencyKey: "collect-1",
    });

    const today = toIstBusinessDate();
    const pending = await lab.query(api.orders.listWorklist, {
      businessDate: today,
      status: "pending_sample",
      paginationOpts: { numItems: 20, cursor: null },
    });
    expect(pending.page).toHaveLength(2);

    const cbcOrder = pending.page.find((o) => o.serviceCode === "CBC")!;

    // Stale version rejected.
    await expect(
      lab.mutation(api.orders.collectSample, {
        orderId: cbcOrder._id,
        expectedVersion: 99,
      })
    ).rejects.toThrow(/VERSION_CONFLICT/);

    // Collect single order.
    const res = await lab.mutation(api.orders.collectSample, {
      orderId: cbcOrder._id,
      expectedVersion: 1,
    });
    expect(res.version).toBe(2);
    expect(res.sampleCollectedAt).toBeGreaterThan(0);

    // Collecting again fails INVALID_ORDER_TRANSITION.
    await expect(
      lab.mutation(api.orders.collectSample, {
        orderId: cbcOrder._id,
        expectedVersion: 2,
      })
    ).rejects.toThrow(/INVALID_ORDER_TRANSITION/);

    // Filter by department & status.
    const hemaCollected = await lab.query(api.orders.listWorklist, {
      businessDate: today,
      department: "hematology",
      status: "sample_collected",
      paginationOpts: { numItems: 20, cursor: null },
    });
    expect(hemaCollected.page).toHaveLength(1);
    expect(hemaCollected.page[0].serviceCode).toBe("CBC");

    // Batch collect remaining pending sample(s) on same labNo.
    const countsBefore = await lab.query(api.orders.getWorklistCounts, {
      businessDate: today,
    });
    expect(countsBefore.waiting).toBe(1);
    expect(countsBefore.now).toBe(1);
    expect(countsBefore.done).toBe(0);

    const batch = await lab.mutation(api.orders.collectLabSamples, {
      labNo: bill.labNo!,
    });
    expect(batch.collectedCount).toBe(1);

    const countsAfter = await lab.query(api.orders.getWorklistCounts, {
      businessDate: today,
    });
    expect(countsAfter.waiting).toBe(0);
    expect(countsAfter.now).toBe(2);

    // Audit log recorded sample collection.
    const logs = await admin.query(api.users.listAccountAuditLogs, {
      paginationOpts: { numItems: 20, cursor: null },
    });
    expect(logs.page.some((l) => l.action === "order.sample_collected")).toBe(true);
    expect(logs.page.some((l) => l.action === "order.lab_samples_collected")).toBe(
      true
    );
  });

  test("cancelling a bill cancels pending orders and blocks cancelling signed-off bills", async () => {
    const t = createTestConvex();
    await t.mutation(internal.seed.seedInitialUsers, { password: TEST_PASSWORD });
    await t.mutation(internal.seed.seedCatalog, {});

    const reception = await signIn(t, "reception");
    const lab = await signIn(t, "lab");
    const services = await reception.query(api.services.listActive, {});
    const cbc = services.find((s) => s.code === "CBC")!;
    const { patientId } = await reception.mutation(api.patients.create, {
      fullName: "Neha Das",
      mobile: "8011264098",
      ageYears: 27,
      gender: "female",
    });

    const bill1 = await reception.mutation(api.bills.create, {
      patientId,
      items: [{ kind: "service", serviceId: cbc._id, quantity: 1 }],
      paymentMode: "cash",
      receivedPaise: 35000,
      idempotencyKey: "cancel-orders-1",
    });
    const cancelRes = await reception.mutation(api.bills.cancel, {
      billId: bill1.billId,
      expectedVersion: 1,
      reason: "Duplicate entry at desk",
    });
    expect(cancelRes.cancelledOrders).toBe(1);

    const [cancelledOrder] = await lab.query(api.orders.listByLabNo, {
      labNo: bill1.labNo!,
    });
    expect(cancelledOrder.status).toBe("cancelled");

    // Signed-off order blocks bill cancellation.
    const bill2 = await reception.mutation(api.bills.create, {
      patientId,
      items: [{ kind: "service", serviceId: cbc._id, quantity: 1 }],
      paymentMode: "cash",
      receivedPaise: 35000,
      idempotencyKey: "signed-cancel-block",
    });
    const [order2] = await lab.query(api.orders.listByLabNo, {
      labNo: bill2.labNo!,
    });
    await t.run(async (ctx) => {
      await ctx.db.patch("orders", order2._id, { status: "signed_off" });
    });

    await expect(
      reception.mutation(api.bills.cancel, {
        billId: bill2.billId,
        expectedVersion: 1,
        reason: "Trying to cancel signed bill",
      })
    ).rejects.toThrow(/CANNOT_CANCEL_SIGNED_BILL/);
  });
});
