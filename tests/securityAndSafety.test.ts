import { describe, expect, test } from "vitest";
import { convexTest } from "convex-test";
import { registerCore, sessionIdentity } from "@convex-dev/auth/test";
import { registerPassword } from "@convex-dev/auth/components/password/test";
import { registerUsername } from "@convex-dev/auth/components/username/test";
import schema from "../convex/schema";
import { api, internal } from "../convex/_generated/api";
import {
  normalizeIndianMobile,
  parseCompactAge,
  rupeesInputToPaise,
} from "../convex/lib/constants";
import { toIstBusinessDate } from "../convex/lib/dates";
import {
  hasFilledStructuredResult,
  sanitizeReportHtml,
} from "../convex/lib/html";
import { isResultAbnormal } from "../src/lib/abnormalHighlight";
import { matchExtractedTextToRows } from "../src/lib/ocrExtract";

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

describe("PM ship-readiness: XSS sanitizer, OCR accuracy, H/L safety & backend guards", () => {
  test("tokenizer sanitizer blocks nested-tag XSS and preserves clinical < / >", () => {
    const nestedImg = "<<<x>y>img src=x onerror=alert(1)>";
    const cleanedImg = sanitizeReportHtml(nestedImg);
    expect(cleanedImg).not.toMatch(/<img/i);
    expect(cleanedImg).toContain("&lt;&lt;y&gt;img");
    // Idempotent across server + client passes.
    expect(sanitizeReportHtml(cleanedImg)).toBe(cleanedImg);

    const nestedSvg = "<<<x>z>svg/onload=alert(1)>";
    expect(sanitizeReportHtml(nestedSvg)).not.toMatch(/<svg/i);
    expect(sanitizeReportHtml(sanitizeReportHtml(nestedSvg))).not.toMatch(/<svg/i);

    expect(sanitizeReportHtml("<script>alert(1)</script><p>Safe</p>")).toBe(
      "<p>Safe</p>"
    );
    expect(sanitizeReportHtml("<p>WBC < 5000 and Plt > 150000</p>")).toBe(
      "<p>WBC &lt; 5000 and Plt &gt; 150000</p>"
    );
    expect(sanitizeReportHtml("<td><5</td><td>>10</td>")).toBe(
      "<td>&lt;5</td><td>&gt;10</td>"
    );
    expect(sanitizeReportHtml('<td colspan="2" onclick="evil()">Hi</td>')).toBe(
      '<td colspan="2">Hi</td>'
    );
  });

  test("hasFilledStructuredResult rejects blank lab tables but allows filled rows & narratives", () => {
    const blank =
      "<table><thead><tr><th>Parameter</th><th>Result</th><th>Unit</th><th>Ref</th></tr></thead><tbody><tr><td>Hemoglobin</td><td></td><td>g/dL</td><td>13-17</td></tr></tbody></table>";
    expect(hasFilledStructuredResult(blank)).toBe(false);

    const filled =
      "<table><thead><tr><th>Parameter</th><th>Result</th><th>Unit</th><th>Ref</th></tr></thead><tbody><tr><td>Hemoglobin</td><td>14.2</td><td>g/dL</td><td>13-17</td></tr></tbody></table>";
    expect(hasFilledStructuredResult(filled)).toBe(true);

    expect(hasFilledStructuredResult("<p>Liver appears normal in size.</p>")).toBe(
      true
    );
  });

  test("OCR extractor keeps full multi-digit integers, titres, negatives, and blocks cross-analyte mis-maps", () => {
    const rows = [
      { id: "r1", parameter: "Platelet Count", result: "", unit: "/µL", reference: "150000-410000" },
      { id: "r2", parameter: "Total Leukocyte Count (TLC / WBC)", result: "", unit: "/µL", reference: "4000-11000" },
      { id: "r3", parameter: "Total Cholesterol", result: "", unit: "mg/dL", reference: "< 200" },
      { id: "r4", parameter: "HDL Cholesterol", result: "", unit: "mg/dL", reference: "> 40 (M) | > 50 (F)" },
      { id: "r5", parameter: "Urine Protein (Albumin)", result: "", unit: "", reference: "Absent" },
      { id: "r6", parameter: "Serum Creatinine", result: "", unit: "mg/dL", reference: "0.7-1.3" },
      { id: "r7", parameter: "Total T3", result: "", unit: "ng/dL", reference: "80-200" },
      { id: "r8", parameter: "Salmonella Typhi 'O'", result: "", unit: "", reference: "< 1:80" },
      { id: "r9", parameter: "Hemoglobin (Hb)", result: "", unit: "g/dL", reference: "13.0-17.0" },
    ];

    const raw = [
      "Platelet Count 125000 /uL",
      "TLC 8500 /uL",
      "HDL Cholesterol 38 mg/dL",
      "Non-HDL Cholesterol 160 mg/dL",
      "Serum Albumin 4.2 g/dL",
      "Urine Creatinine 85 mg/dL",
      "Free T3 3.2 pg/mL",
      "Salmonella Typhi O 1:160",
      "Hemoglobin 13.0 - 17.0 g/dL",
    ].join("\n");

    const matches = matchExtractedTextToRows(raw, rows);
    const byId = new Map(matches.map((m) => [m.rowId, m]));

    expect(byId.get("r1")?.extractedValue).toBe("125000");
    expect(byId.get("r2")?.extractedValue).toBe("8500");
    expect(byId.get("r3")).toBeUndefined(); // HDL must not map to Total Cholesterol
    expect(byId.get("r4")?.extractedValue).toBe("38"); // Non-HDL must not override HDL
    expect(byId.get("r5")).toBeUndefined(); // Serum Albumin must not map to Urine Protein
    expect(byId.get("r6")).toBeUndefined(); // Urine Creatinine must not map to Serum Creatinine
    expect(byId.get("r7")).toBeUndefined(); // Free T3 must not map to Total T3
    expect(byId.get("r8")?.extractedValue).toBe("1:160");
    expect(byId.get("r9")).toBeUndefined(); // Reference interval only must be skipped
  });

  test("abnormal highlight handles strict </>, Widal titres, gender=other, compact units, and ranges", () => {
    expect(isResultAbnormal("200", "< 200")).toBe("high");
    expect(isResultAbnormal("199", "< 200")).toBeNull();
    expect(isResultAbnormal("200", "≤ 200")).toBeNull();
    expect(isResultAbnormal("40", "> 40 (M) | > 50 (F)", "male")).toBe("low");
    expect(isResultAbnormal("45", "> 40 (M) | > 50 (F)", "female")).toBe("low");
    expect(isResultAbnormal("12.5", "M: 13.0 – 17.0 | F: 12.0 – 15.0", "other")).toBeNull();
    expect(isResultAbnormal("1:160", "< 1:80")).toBe("high");
    expect(isResultAbnormal("2", "< 1:80")).toBeNull();
    expect(isResultAbnormal(">1000", "< 150")).toBe("high");
    expect(isResultAbnormal("10.0%", "4.0 – 5.6")).toBe("high");
    expect(isResultAbnormal("20-25", "0 – 5")).toBe("high");
  });

  test("age, mobile, and rupee helpers handle newborn 0D, compound ages, and commas", () => {
    expect(parseCompactAge("0D")).toEqual({ ageYears: 0, ageDays: 0 });
    expect(parseCompactAge("45D")).toEqual({ ageYears: 0, ageDays: 45 });
    expect(parseCompactAge("18M")).toEqual({ ageYears: 1, ageMonths: 6 });
    expect(parseCompactAge("1Y 6M")).toEqual({ ageYears: 1, ageMonths: 6 });
    expect(parseCompactAge("0Y")).toBeNull();
    expect(normalizeIndianMobile("00919864012345")).toBe("9864012345");
    expect(normalizeIndianMobile("+91-09864012345")).toBe("9864012345");
    expect(rupeesInputToPaise("1,000.50")).toBe(100050);
    expect(rupeesInputToPaise("₹500")).toBe(50000);
    expect(rupeesInputToPaise("500.")).toBe(50000);
  });

  test("seedDemoDay allocates 4 distinct UHIDs, bills.getById blocks lab/doctor, and open order snapshots sync on patient edit", async () => {
    const t = createTestConvex();
    await t.mutation(internal.seed.seedInitialUsers, { password: TEST_PASSWORD });
    await t.mutation(internal.seed.seedCatalog, {});
    await t.mutation(internal.seed.seedTemplates, {});
    await t.mutation(internal.seed.seedFacilitySettings, {});

    const today = toIstBusinessDate();
    await t.mutation(internal.seed.seedDemoDay, { businessDate: today });

    const patients = await t.run(async (ctx) => ctx.db.query("patients").take(10));
    const uhids = patients.map((p) => p.uhid);
    expect(patients).toHaveLength(4);
    expect(new Set(uhids).size).toBe(4);

    const reception = await signIn(t, "reception");
    const lab = await signIn(t, "lab");
    const doctor = await signIn(t, "doctor");

    const dayBills = await t.run(async (ctx) => ctx.db.query("bills").take(10));
    await expect(
      lab.query(api.bills.getById, { billId: dayBills[0]._id })
    ).rejects.toThrow(/FORBIDDEN/);
    await expect(
      doctor.query(api.bills.getById, { billId: dayBills[0]._id })
    ).rejects.toThrow(/FORBIDDEN/);

    // Updating patient gender syncs non-signed orders so H/L flags stay accurate.
    const bikash = patients.find((p) => p.fullName === "Bikash Das")!;
    await reception.mutation(api.patients.update, {
      patientId: bikash._id,
      expectedVersion: bikash.version,
      fullName: "Bikash Das",
      mobile: bikash.mobile,
      ageYears: 34,
      gender: "female",
    });
    const bikashOrders = await t.run(async (ctx) =>
      ctx.db
        .query("orders")
        .withIndex("by_patient_createdAt", (q) => q.eq("patientId", bikash._id))
        .take(10)
    );
    expect(bikashOrders.every((o) => o.patientSnapshot.gender === "female")).toBe(
      true
    );

    // Blank structured table is rejected server-side.
    const cbcOrd = bikashOrders.find((o) => o.serviceCode === "CBC")!;
    await expect(
      lab.mutation(api.reports.saveDraft, {
        orderId: cbcOrd._id,
        expectedVersion: cbcOrd.version,
        contentHtml:
          "<table><thead><tr><th>Parameter</th><th>Result</th><th>Unit</th><th>Ref</th></tr></thead><tbody><tr><td>Hb</td><td></td><td>g/dL</td><td>13-17</td></tr></tbody></table>",
      })
    ).rejects.toThrow(/at least one result/i);
  });
});
