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

describe("Sprint 3: split paymentLegs, 1-list labCases, relaxed sample gate, and reception handoff", () => {
  test("split paymentLegs allocate exact mode counters, validate sum/modes, and reverse cleanly on cancel", async () => {
    const t = createTestConvex();
    await t.mutation(internal.seed.seedInitialUsers, { password: TEST_PASSWORD });
    await t.mutation(internal.seed.seedCatalog, {});

    const reception = await signIn(t, "reception");
    const admin = await signIn(t, "admin");
    const today = toIstBusinessDate();

    const services = await reception.query(api.services.listActive, {});
    const usg = services.find((s) => s.code === "USG-ABD")!; // 120000 paise
    const { patientId } = await reception.mutation(api.patients.create, {
      fullName: "Split Test Patient",
      mobile: "9864099111",
      ageYears: 36,
      gender: "female",
    });

    // Rejects mismatched split sum.
    await expect(
      reception.mutation(api.bills.create, {
        patientId,
        items: [{ kind: "service", serviceId: usg._id, quantity: 1 }],
        paymentMode: "split",
        receivedPaise: 100000,
        paymentLegs: [
          { mode: "cash", amountPaise: 40000 },
          { mode: "upi", amountPaise: 50000 },
        ],
        idempotencyKey: "split-bad-sum",
      })
    ).rejects.toThrow(/sum exactly/);

    // Rejects single distinct mode disguised as split.
    await expect(
      reception.mutation(api.bills.create, {
        patientId,
        items: [{ kind: "service", serviceId: usg._id, quantity: 1 }],
        paymentMode: "split",
        receivedPaise: 100000,
        paymentLegs: [
          { mode: "cash", amountPaise: 50000 },
          { mode: "cash", amountPaise: 50000 },
        ],
        idempotencyKey: "split-one-mode",
      })
    ).rejects.toThrow(/at least 2 different/);

    // Valid Cash ₹400 + UPI ₹600 with ₹200 due.
    const created = await reception.mutation(api.bills.create, {
      patientId,
      items: [{ kind: "service", serviceId: usg._id, quantity: 1 }],
      paymentMode: "split",
      receivedPaise: 100000,
      paymentLegs: [
        { mode: "cash", amountPaise: 40000 },
        { mode: "upi", amountPaise: 60000, ref: "UPI-SPLIT-1" },
      ],
      idempotencyKey: "split-ok-1",
    });

    const summary = await admin.query(api.collection.getDailySummary, {
      businessDate: today,
    });
    expect(summary.byPaymentMode.cash).toBe(40000);
    expect(summary.byPaymentMode.upi).toBe(60000);
    expect(summary.byPaymentMode.split).toBe(0);
    expect(summary.duePaise).toBe(20000);

    // effectiveModes unpacks split legs cleanly.
    const dayBills = await admin.query(api.collection.listDailyBills, {
      businessDate: today,
      paginationOpts: { numItems: 10, cursor: null },
    });
    expect(dayBills.page[0].effectiveModes).toEqual(["cash", "upi"]);

    // Cancelling reverses each payment leg back to zero.
    await reception.mutation(api.bills.cancel, {
      billId: created.billId,
      expectedVersion: 1,
      reason: "Customer cancelled scan",
    });
    const afterCancel = await admin.query(api.collection.getDailySummary, {
      businessDate: today,
    });
    expect(afterCancel.byPaymentMode.cash).toBe(0);
    expect(afterCancel.byPaymentMode.upi).toBe(0);
    expect(afterCancel.duePaise).toBe(0);
  });

  test("listCases groups by labNo, allows reporting from pending_sample, and hides drafts from reception handoff", async () => {
    const t = createTestConvex();
    await t.mutation(internal.seed.seedInitialUsers, { password: TEST_PASSWORD });
    await t.mutation(internal.seed.seedCatalog, {});

    const reception = await signIn(t, "reception");
    const lab = await signIn(t, "lab");
    const doctor = await signIn(t, "doctor");
    const today = toIstBusinessDate();

    const pkgs = await reception.query(api.packages.listActive, {});
    const fever = pkgs.find((p) => p.code === "PKG-FEVER")!; // 4 orders under 1 labNo
    const { patientId } = await reception.mutation(api.patients.create, {
      fullName: "Lab Case Patient",
      mobile: "9435099222",
      ageYears: 29,
      gender: "male",
    });

    const bill = await reception.mutation(api.bills.create, {
      patientId,
      items: [{ kind: "package", packageId: fever._id, quantity: 1 }],
      paymentMode: "cash",
      receivedPaise: 110000,
      idempotencyKey: "case-group-1",
    });

    // Single case row returned instead of 4 duplicate rows.
    const grouped = await lab.query(api.orders.listCases, {
      businessDate: today,
      filter: "all",
    });
    expect(grouped.cases).toHaveLength(1);
    expect(grouped.cases[0].orders).toHaveLength(4);
    expect(grouped.counts.toCollect).toBe(1);

    const [cbc, lft] = grouped.cases[0].orders;

    // Relaxed gate: lab can save draft directly on pending_sample without being blocked!
    const draft = await lab.mutation(api.reports.saveDraft, {
      orderId: cbc._id,
      expectedVersion: cbc.version,
      contentHtml: "<p>Hb 14.1 g/dL</p>",
    });
    expect(draft.versionNumber).toBe(1);

    // Doctor signs off LFT directly from pending_sample.
    await doctor.mutation(api.reports.signOff, {
      orderId: lft._id,
      expectedVersion: lft.version,
      contentHtml: "<p>Total Bilirubin 0.8 mg/dL</p>",
    });

    // Reception sees progress "1/4 signed" and ONLY signed LFT in receipt handoff — NEVER draft CBC!
    const summaries = await reception.query(api.orders.getBillReportSummaries, {
      labNos: [bill.labNo!],
    });
    expect(summaries[bill.labNo!]).toEqual({
      total: 4,
      signed: 1,
      draft: 1,
      pending: 2,
      pendingSample: 2,
      sampleCollected: 0,
      hasOnlyDirectOrders: false,
      cancelled: 0,
    });

    const signedPacket = await reception.query(
      api.reports.getSignedLabPacketForReceipt,
      { labNo: bill.labNo! }
    );
    expect(signedPacket).toHaveLength(1);
    expect(signedPacket[0].order._id).toBe(lft._id);
    expect(signedPacket[0].latestVersion.status).toBe("signed_off");

    // Reception is still blocked from raw report endpoint.
    await expect(
      reception.query(api.reports.getLabPacket, { labNo: bill.labNo! })
    ).rejects.toThrow(/FORBIDDEN/);

    // Reception is blocked from case attachments.
    await expect(
      reception.query(api.attachments.listByLabNo, { labNo: bill.labNo! })
    ).rejects.toThrow(/FORBIDDEN/);
  });

  test("seedDemoDay is idempotent, getPipelineSnapshot aggregates counts for all roles, and workflowMode updates safely", async () => {
    const t = createTestConvex();
    await t.mutation(internal.seed.seedInitialUsers, { password: TEST_PASSWORD });
    await t.mutation(internal.seed.seedCatalog, {});
    await t.mutation(internal.seed.seedTemplates, {});
    await t.mutation(internal.seed.seedFacilitySettings, {});

    const today = toIstBusinessDate();
    const first = await t.mutation(internal.seed.seedDemoDay, {
      businessDate: today,
    });
    expect(first.skipped).toBe(false);
    expect(first.patientsCreated).toBe(4);
    expect(first.billsCreated).toBe(5);
    expect(first.ordersCreated).toBe(6);

    const second = await t.mutation(internal.seed.seedDemoDay, {
      businessDate: today,
    });
    expect(second.skipped).toBe(true);
    expect(second.billsCreated).toBe(0);

    const reception = await signIn(t, "reception");
    const admin = await signIn(t, "admin");
    const snap = await reception.query(api.orders.getPipelineSnapshot, {
      businessDate: today,
    });
    expect(snap).toEqual({
      billedToday: 5,
      duePaise: 25000,
      toCollect: 1,
      inProgress: 1,
      awaitingSign: 1,
      signedReady: 1,
      capped: false,
    });

    await admin.mutation(api.facility.update, {
      hospitalName: "Test Clinic",
      addressLines: ["Main Road"],
      cityStatePin: "Guwahati, Assam 781001",
      phone: "+91 98640 00001",
      reportFooterNote: "Footer",
      receiptFooterNote: "Receipt",
      showDiscountApproverOnPatientCopy: false,
      defaultReceiptPaper: "a5",
      defaultLetterheadMode: "digital",
      preprintedTopMarginMm: 38,
      workflowMode: "doctor_led_lab",
    });

    const fac = await reception.query(api.facility.get, {});
    expect(fac.workflowMode).toBe("doctor_led_lab");

    await expect(
      reception.mutation(api.facility.update, {
        hospitalName: "Hack",
        addressLines: [],
        cityStatePin: "X",
        phone: "1",
        reportFooterNote: "",
        receiptFooterNote: "",
        showDiscountApproverOnPatientCopy: false,
        defaultReceiptPaper: "a5",
        defaultLetterheadMode: "digital",
        preprintedTopMarginMm: 38,
        workflowMode: "opd_only",
      })
    ).rejects.toThrow(/FORBIDDEN/);
  });
});
