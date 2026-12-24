import { registerPassword } from "@convex-dev/auth/components/password/test";
import { registerUsername } from "@convex-dev/auth/components/username/test";
import { registerCore, sessionIdentity } from "@convex-dev/auth/test";
import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";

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

describe("facilitySettings, cashier snapshot & lab packet", () => {
  async function setup() {
    const t = createTestConvex();
    await t.mutation(internal.seed.seedInitialUsers, {
      password: TEST_PASSWORD,
    });
    await t.mutation(internal.seed.seedCatalog, {});
    await t.mutation(internal.seed.seedTemplates, {});

    return {
      t,
      admin: await signIn(t, "admin"),
      reception: await signIn(t, "reception"),
      lab: await signIn(t, "lab"),
      doctor: await signIn(t, "doctor"),
    };
  }

  it("returns demo defaults to staff, enforces admin-only updates, and audits changes", async () => {
    const { t, admin, reception, lab } = await setup();

    const initial = await reception.query(api.facility.get, {});
    expect(initial.isConfigured).toBe(false);
    expect(initial.hospitalName).toBe("Demo Diagnostic Centre");
    expect(initial.showDiscountApproverOnPatientCopy).toBe(false);

    await expect(
      lab.mutation(api.facility.generateLogoUploadUrl, {})
    ).rejects.toThrow("FORBIDDEN");

    await expect(
      reception.mutation(api.facility.update, {
        hospitalName: "Unauthorized Clinic",
        addressLines: ["1 Main Rd"],
        cityStatePin: "City 781000",
        phone: "9999999999",
        reportFooterNote: "Footer",
        receiptFooterNote: "Receipt",
        showDiscountApproverOnPatientCopy: false,
        defaultReceiptPaper: "a5",
        defaultLetterheadMode: "digital",
        preprintedTopMarginMm: 35,
      })
    ).rejects.toThrow("FORBIDDEN");

    await admin.mutation(api.facility.update, {
      hospitalName: "Northside Sample Hospital",
      tagline: "Diagnostic Wing",
      addressLines: ["42 Park Lane", "Sector B"],
      cityStatePin: "Sampletown, Assam 781001",
      phone: "+91 90000 11111",
      registrationNo: "TEST-REG-099",
      reportFooterNote: "Correlate clinically.",
      receiptFooterNote: "Keep receipt safe.",
      showDiscountApproverOnPatientCopy: true,
      defaultReceiptPaper: "thermal80",
      defaultLetterheadMode: "preprinted",
      preprintedTopMarginMm: 42,
      pcpndtDeclaration: "No prenatal sex determination performed.",
    });

    const updated = await lab.query(api.facility.get, {});
    expect(updated.isConfigured).toBe(true);
    expect(updated.hospitalName).toBe("Northside Sample Hospital");
    expect(updated.defaultReceiptPaper).toBe("thermal80");
    expect(updated.defaultLetterheadMode).toBe("preprinted");
    expect(updated.preprintedTopMarginMm).toBe(42);
    expect(updated.showDiscountApproverOnPatientCopy).toBe(true);

    const audits = await t.run(async (ctx) =>
      ctx.db.query("auditLogs").collect()
    );
    expect(audits.some((a) => a.action === "facility.updated")).toBe(true);

    const seedRes = await t.mutation(internal.seed.seedFacilitySettings, {});
    expect(seedRes.status).toBe("skipped");
  });

  it("snapshots createdByName on bills and bundles multi-test labNo packet", async () => {
    const { reception, lab, doctor } = await setup();

    const patient = await reception.mutation(api.patients.create, {
      fullName: "Meera Devi",
      mobile: "9876543210",
      gender: "female",
      ageYears: 32,
      idempotencyKey: "pt-fac-1",
    });

    const services = await reception.query(api.services.listActive, {});
    const cbc = services.find((s) => s.code === "CBC")!;
    const lft = services.find((s) => s.code === "LFT")!;

    const billRes = await reception.mutation(api.bills.create, {
      patientId: patient.patientId,
      items: [
        { kind: "service", serviceId: cbc._id, quantity: 1 },
        { kind: "service", serviceId: lft._id, quantity: 1 },
      ],
      paymentMode: "cash",
      receivedPaise: cbc.pricePaise + lft.pricePaise,
      idempotencyKey: "bill-fac-1",
    });

    const billDoc = await reception.query(api.bills.getById, {
      billId: billRes.billId,
    });
    expect(billDoc?.createdByName).toBe("Rahul Bora");

    const orders = await lab.query(api.orders.listByLabNo, {
      labNo: billRes.labNo!,
    });
    expect(orders).toHaveLength(2);

    await lab.mutation(api.orders.collectLabSamples, {
      labNo: billRes.labNo!,
    });

    const refreshed = await lab.query(api.orders.listByLabNo, {
      labNo: billRes.labNo!,
    });
    for (const ord of refreshed) {
      await doctor.mutation(api.reports.signOff, {
        orderId: ord._id,
        expectedVersion: ord.version,
        contentHtml: "<p>Verified finding</p>",
      });
    }

    const packet = await doctor.query(api.reports.getLabPacket, {
      labNo: billRes.labNo!,
    });
    expect(packet).toHaveLength(2);
    expect(packet.every((p) => p.latestVersion?.status === "signed_off")).toBe(
      true
    );

    await expect(
      reception.query(api.reports.getLabPacket, {
        labNo: billRes.labNo!,
      })
    ).rejects.toThrow("FORBIDDEN");
  });
});
