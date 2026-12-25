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

async function setupCollectedOrder(t: ReturnType<typeof createTestConvex>) {
  await t.mutation(internal.seed.seedInitialUsers, { password: TEST_PASSWORD });
  await t.mutation(internal.seed.seedCatalog, {});
  await t.mutation(internal.seed.seedTemplates, {});

  const reception = await signIn(t, "reception");
  const lab = await signIn(t, "lab");
  const doctor = await signIn(t, "doctor");
  const admin = await signIn(t, "admin");

  const services = await reception.query(api.services.listActive, {});
  const cbc = services.find((s) => s.code === "CBC")!;
  const { patientId } = await reception.mutation(api.patients.create, {
    fullName: "Rajesh Bora",
    mobile: "9864021455",
    ageYears: 42,
    gender: "male",
  });
  const bill = await reception.mutation(api.bills.create, {
    patientId,
    items: [{ kind: "service", serviceId: cbc._id, quantity: 1 }],
    paymentMode: "cash",
    receivedPaise: 35000,
    idempotencyKey: "rep-order-1",
  });
  const [order] = await lab.query(api.orders.listByLabNo, { labNo: bill.labNo! });
  const collected = await lab.mutation(api.orders.collectSample, {
    orderId: order._id,
    expectedVersion: order.version,
  });

  return {
    reception,
    lab,
    doctor,
    admin,
    orderId: order._id,
    orderVersion: collected.version,
  };
}

describe("Step 5 templates, draft entry, doctor-only sign-off, and immutable amendments", () => {
  test("seedTemplates is idempotent and seeds all 19 clinical templates", async () => {
    const t = createTestConvex();
    const first = await t.mutation(internal.seed.seedTemplates, {});
    expect(first).toEqual({ created: 19, skipped: 0 });

    const second = await t.mutation(internal.seed.seedTemplates, {});
    expect(second).toEqual({ created: 0, skipped: 19 });
  });

  test("lab saves drafts but cannot sign off; admin cannot edit drafts, sign off, or amend", async () => {
    const t = createTestConvex();
    const { reception, lab, admin, orderId, orderVersion } =
      await setupCollectedOrder(t);

    // Reception blocked from viewing report or templates.
    await expect(reception.query(api.reports.getByOrder, { orderId })).rejects.toThrow(
      /FORBIDDEN/
    );
    await expect(reception.query(api.templates.listActive, {})).rejects.toThrow(
      /FORBIDDEN/
    );

    // Lab saves draft v1.
    const draftRes = await lab.mutation(api.reports.saveDraft, {
      orderId,
      expectedVersion: orderVersion,
      templateCode: "TPL-CBC",
      contentHtml: "<table><tr><td>Hemoglobin</td><td>13.8</td></tr></table>",
    });
    expect(draftRes.versionNumber).toBe(1);

    // Lab cannot sign off.
    await expect(
      lab.mutation(api.reports.signOff, {
        orderId,
        expectedVersion: draftRes.orderVersion,
      })
    ).rejects.toThrow(/FORBIDDEN/);

    // Admin cannot save draft or sign off.
    await expect(
      admin.mutation(api.reports.saveDraft, {
        orderId,
        expectedVersion: draftRes.orderVersion,
        contentHtml: "<p>Admin edit</p>",
      })
    ).rejects.toThrow(/FORBIDDEN/);

    await expect(
      admin.mutation(api.reports.signOff, {
        orderId,
        expectedVersion: draftRes.orderVersion,
      })
    ).rejects.toThrow(/FORBIDDEN/);
  });

  test("doctor signs off v1 with credentials snapshot, locks edits, and creates immutable v2 amendment", async () => {
    const t = createTestConvex();
    const { lab, doctor, admin, orderId, orderVersion } =
      await setupCollectedOrder(t);

    const draft = await lab.mutation(api.reports.saveDraft, {
      orderId,
      expectedVersion: orderVersion,
      templateCode: "TPL-CBC",
      contentHtml: "<p>Hb: 12.1 g/dL</p><script>alert(1)</script>",
    });

    const signed = await doctor.mutation(api.reports.signOff, {
      orderId,
      expectedVersion: draft.orderVersion,
    });
    expect(signed.versionNumber).toBe(1);

    const afterSign = await doctor.query(api.reports.getByOrder, { orderId });
    expect(afterSign?.order.status).toBe("signed_off");
    expect(afterSign?.latestVersion?.contentHtml).not.toContain("<script>");
    expect(afterSign?.latestVersion?.signedOffQualification).toBe(
      "MD Pathology"
    );
    expect(afterSign?.latestVersion?.signedOffRegistrationNo).toBe(
      "AMC-2019-04821"
    );

    const v1Snapshot = afterSign!.latestVersion!;

    // Draft edits are now rejected on signed orders.
    await expect(
      lab.mutation(api.reports.saveDraft, {
        orderId,
        expectedVersion: signed.orderVersion,
        contentHtml: "<p>Silent edit attempt</p>",
      })
    ).rejects.toThrow(/INVALID_ORDER_TRANSITION/);

    // Admin CANNOT amend signed report.
    await expect(
      admin.mutation(api.reports.amendSignedReport, {
        orderId,
        expectedVersion: signed.orderVersion,
        amendmentReason: "Admin trying to amend",
        contentHtml: "<p>Hb: 12.5 g/dL</p>",
      })
    ).rejects.toThrow(/FORBIDDEN/);

    // Short amendment reason rejected.
    await expect(
      doctor.mutation(api.reports.amendSignedReport, {
        orderId,
        expectedVersion: signed.orderVersion,
        amendmentReason: "fix",
        contentHtml: "<p>Hb: 12.5 g/dL</p>",
      })
    ).rejects.toThrow(/5 characters/);

    // Doctor amends signed report -> v2 created, v1 untouched byte-for-byte.
    const amended = await doctor.mutation(api.reports.amendSignedReport, {
      orderId,
      expectedVersion: signed.orderVersion,
      amendmentReason: "Re-checked analyzer dilution run",
      contentHtml: "<p>Hb: 12.5 g/dL (corrected)</p>",
    });
    expect(amended.versionNumber).toBe(2);
    expect(amended.previousVersionId).toBe(v1Snapshot._id);

    const afterAmend = await doctor.query(api.reports.getByOrder, { orderId });
    expect(afterAmend?.versions).toHaveLength(2);
    const reloadedV1 = afterAmend!.versions.find((v) => v._id === v1Snapshot._id)!;
    const reloadedV2 = afterAmend!.versions.find(
      (v) => v._id === amended.reportVersionId
    )!;

    expect(reloadedV1).toEqual(v1Snapshot);
    expect(reloadedV2.isAmendment).toBe(true);
    expect(reloadedV2.previousVersionId).toBe(v1Snapshot._id);
    expect(reloadedV2.amendmentReason).toBe("Re-checked analyzer dilution run");

    const logs = await admin.query(api.users.listAccountAuditLogs, {
      paginationOpts: { numItems: 20, cursor: null },
    });
    expect(logs.page.some((l) => l.action === "report.signed_off")).toBe(true);
    expect(logs.page.some((l) => l.action === "report.amended")).toBe(true);
  });

  test("only admin can edit reportTemplates while lab and doctor can read active templates", async () => {
    const t = createTestConvex();
    await t.mutation(internal.seed.seedInitialUsers, { password: TEST_PASSWORD });
    await t.mutation(internal.seed.seedTemplates, {});

    const admin = await signIn(t, "admin");
    const lab = await signIn(t, "lab");
    const doctor = await signIn(t, "doctor");

    const labTemplates = await lab.query(api.templates.listActive, {});
    expect(labTemplates).toHaveLength(19);

    const docTemplates = await doctor.query(api.templates.listActive, {
      serviceCode: "CBC",
    });
    expect(docTemplates).toHaveLength(1);
    expect(docTemplates[0].code).toBe("TPL-CBC");

    for (const actor of [lab, doctor]) {
      await expect(
        actor.mutation(api.templates.upsertTemplate, {
          code: "TPL-CUSTOM",
          name: "Custom",
          department: "hematology",
          contentHtml: "<p>Custom</p>",
        })
      ).rejects.toThrow(/FORBIDDEN/);
    }

    // Duplicate active serviceCode rejected.
    await expect(
      admin.mutation(api.templates.upsertTemplate, {
        code: "TPL-CBC-DUP",
        name: "Duplicate CBC",
        department: "hematology",
        serviceCode: "CBC",
        contentHtml: "<p>Dup</p>",
      })
    ).rejects.toThrow(/already mapped to CBC/);

    const created = await admin.mutation(api.templates.upsertTemplate, {
      code: "TPL-PTINR",
      name: "PT / INR Template",
      department: "hematology",
      serviceCode: "PTINR",
      contentHtml: "<table><tr><td>PT</td><td></td><td>sec</td></tr></table>",
    });
    expect(created.version).toBe(1);

    const updated = await admin.mutation(api.templates.upsertTemplate, {
      templateId: created.templateId,
      expectedVersion: 1,
      code: "TPL-PTINR",
      name: "PT / INR (Automated)",
      department: "hematology",
      serviceCode: "PTINR",
      contentHtml:
        "<table><tr><td>INR</td><td></td><td>ratio</td></tr></table>",
    });
    expect(updated.version).toBe(2);
  });
});
