import { describe, expect, test } from "vitest";
import {
  parseStructuredReportTable,
  serializeStructuredReportTable,
} from "../src/lib/reportTable";
import { matchExtractedTextToRows } from "../src/lib/ocrExtract";

const CBC_HTML = `<table>
<thead><tr><th>Parameter</th><th>Result</th><th>Unit</th><th>Biological Reference Interval</th></tr></thead>
<tbody>
<tr><td>Hemoglobin (Hb)</td><td></td><td>g/dL</td><td>M: 13.0 – 17.0 | F: 12.0 – 15.0</td></tr>
<tr><td>Total Leukocyte Count (TLC / WBC)</td><td></td><td>/µL</td><td>4,000 – 11,000</td></tr>
<tr><td>Platelet Count</td><td></td><td>/µL</td><td>1,50,000 – 4,10,000</td></tr>
<tr><td>MCV</td><td></td><td>fL</td><td>83 – 101</td></tr>
</tbody>
</table>
<p><em>Method: Automated Hematology Analyzer</em></p>`;

describe("Structured report table parser & offline OCR matcher", () => {
  test("parses quantitative 4-col table and round-trips preserving footer", () => {
    const parsed = parseStructuredReportTable(CBC_HTML);
    expect(parsed).not.toBeNull();
    expect(parsed?.hasUnitColumn).toBe(true);
    expect(parsed?.rows).toHaveLength(4);
    expect(parsed?.rows[0].parameter).toBe("Hemoglobin (Hb)");

    const updated = parsed!.rows.map((r, i) =>
      i === 0 ? { ...r, result: "10.5" } : r
    );
    const serialized = serializeStructuredReportTable(parsed!, updated);
    expect(serialized).toContain("<td>10.5</td>");
    expect(serialized).toContain("Automated Hematology Analyzer");
  });

  test("returns null for narrative ultrasound/radiology templates", () => {
    const usgHtml = `<p><strong>Liver:</strong> Normal in size.</p><h3>Impression</h3><p>Normal study.</p>`;
    expect(parseStructuredReportTable(usgHtml)).toBeNull();
  });

  test("parses 3-col table without unit column", () => {
    const urine = `<table><thead><tr><th>Parameter</th><th>Result</th><th>Reference</th></tr></thead><tbody><tr><td>Pus Cells</td><td>2</td><td>0 - 5</td></tr></tbody></table>`;
    const parsed = parseStructuredReportTable(urine);
    expect(parsed?.hasUnitColumn).toBe(false);
    expect(parsed?.rows[0]).toMatchObject({
      parameter: "Pus Cells",
      result: "2",
      reference: "0 - 5",
    });
  });

  test("matches messy analyzer PDF/OCR lines to structured rows", () => {
    const parsed = parseStructuredReportTable(CBC_HTML)!;
    const raw = [
      "AUTO HEMATOLOGY REPORT",
      "Hb: 11.2 g/dL   12.0-15.0",
      "WBC  8,400 /uL  4000-11000",
      "Platelets 2,10,000 /uL",
      "MCV: 88.4 fL",
    ].join("\n");

    const matches = matchExtractedTextToRows(raw, parsed.rows);
    expect(matches).toHaveLength(4);
    expect(matches.find((m) => m.parameter.includes("Hemoglobin"))?.extractedValue).toBe("11.2");
    expect(matches.find((m) => m.parameter.includes("Leukocyte"))?.extractedValue).toBe("8,400");
    expect(matches.find((m) => m.parameter.includes("Platelet"))?.extractedValue).toBe("2,10,000");
    expect(matches.find((m) => m.parameter === "MCV")?.extractedValue).toBe("88.4");
  });
});
