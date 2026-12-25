import { registerPassword } from "@convex-dev/auth/components/password/test";
import { registerUsername } from "@convex-dev/auth/components/username/test";
import { registerCore, sessionIdentity } from "@convex-dev/auth/test";
import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api, internal } from "../convex/_generated/api";
import { toIstBusinessDate } from "../convex/lib/dates";
import schema from "../convex/schema";
import { buildUpiUri } from "../src/lib/upiUri";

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

describe("Front desk date directory & UPI QR config", () => {
  async function setup() {
    const t = createTestConvex();
    await t.mutation(internal.seed.seedInitialUsers, {
      password: TEST_PASSWORD,
    });
    await t.mutation(internal.seed.seedCatalog, {});
    return {
      t,
      admin: await signIn(t, "admin"),
      reception: await signIn(t, "reception"),
      lab: await signIn(t, "lab"),
      doctor: await signIn(t, "doctor"),
    };
  }

  it("deduplicates registered + billed patients by IST date and blocks lab/doctor", async () => {
    const { reception, lab, doctor } = await setup();
    const services = await reception.query(api.services.listActive, {});
    const cbc = services.find((s) => s.code === "CBC");
    expect(cbc).toBeDefined();

    const p1 = await reception.mutation(api.patients.create, {
      fullName: "Arun Sharma",
      mobile: "9864011122",
      ageYears: 45,
      gender: "male",
    });
    const p2 = await reception.mutation(api.patients.create, {
      fullName: "Meera Sharma",
      mobile: "9864011122",
      ageYears: 41,
      gender: "female",
    });

    await reception.mutation(api.bills.create, {
      patientId: p1.patientId,
      items: [{ kind: "service", serviceId: cbc!._id, quantity: 1 }],
      paymentMode: "cash",
      receivedPaise: 10000,
      idempotencyKey: "bill-dir-1",
    });

    const today = toIstBusinessDate(Date.now());
    const activity = await reception.query(api.patients.listActivityByDate, {
      businessDate: today,
    });

    expect(activity.patientCount).toBe(2);
    expect(activity.billCount).toBe(1);
    expect(activity.dueCount).toBe(1);
    expect(activity.totalBilledPaise).toBe(cbc!.pricePaise);
    const p1Row = activity.visits.find((v) => v.patientId === p1.patientId);
    const p2Row = activity.visits.find((v) => v.patientId === p2.patientId);
    expect(p1Row?.dayDuePaise).toBe(cbc!.pricePaise - 10000);
    expect(p2Row?.billCount).toBe(0);

    const counts = await reception.query(api.patients.getRecentDateCounts, {
      dates: [today, "2020-01-01"],
    });
    expect(counts[today]).toBe(2);
    expect(counts["2020-01-01"]).toBe(0);

    await expect(
      lab.query(api.patients.listActivityByDate, { businessDate: today })
    ).rejects.toThrow("FORBIDDEN");
    await expect(
      doctor.query(api.patients.getRecentDateCounts, { dates: [today] })
    ).rejects.toThrow("FORBIDDEN");
  });

  it("validates direct UPI settings (admin-only) and formats percent-encoded NPCI URI", async () => {
    const { admin, reception } = await setup();

    await expect(
      reception.mutation(api.facility.updatePayments, {
        upiVpa: "clinic@upi",
        upiMerchantMode: false,
      })
    ).rejects.toThrow("FORBIDDEN");

    await expect(
      admin.mutation(api.facility.updatePayments, {
        upiVpa: "not-a-vpa",
        upiMerchantMode: false,
      })
    ).rejects.toThrow(/valid UPI ID/i);

    await expect(
      admin.mutation(api.facility.updatePayments, {
        upiVpa: "clinic@upi",
        upiMerchantMode: true,
        upiMc: "12",
      })
    ).rejects.toThrow(/4 digits/i);

    await admin.mutation(api.facility.updatePayments, {
      upiVpa: "demo.clinic@okicici",
      upiPayeeName: "Demo Clinic",
      upiMerchantMode: false,
    });

    const fac = await reception.query(api.facility.get, {});
    expect(fac.upiVpa).toBe("demo.clinic@okicici");
    expect(fac.upiMerchantMode).toBe(false);

    // Personal mode must omit tr & mc and use %20 (not +)
    const personalUri = buildUpiUri({
      vpa: "demo.clinic@okicici",
      payeeName: "Demo Clinic",
      amountPaise: 35000,
      note: "OPD OPD-2026-00001",
      merchantMode: false,
      txnRef: "BILL123",
      mcc: "8062",
    });
    expect(personalUri).toContain("pn=Demo%20Clinic");
    expect(personalUri).toContain("am=350.00");
    expect(personalUri).toContain("cu=INR");
    expect(personalUri).not.toContain("tr=");
    expect(personalUri).not.toContain("mc=");
    expect(personalUri).not.toContain("+");

    // Merchant mode includes tr & mc
    const merchantUri = buildUpiUri({
      vpa: "demo.clinic@icici",
      payeeName: "Demo Clinic",
      amountPaise: 125050,
      merchantMode: true,
      txnRef: "BILL-20261225-0001",
      mcc: "8062",
    });
    expect(merchantUri).toContain("tr=BILL202612250001");
    expect(merchantUri).toContain("mc=8062");
    expect(merchantUri).toContain("am=1250.50");
  });
});
