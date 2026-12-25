import type { StructuredReportRow } from "./reportTable";

export type OcrCandidateMatch = {
  rowId: string;
  parameter: string;
  extractedValue: string;
  unit: string;
  confidence: "high" | "review";
  rawLine: string;
  accepted: boolean;
};

/**
 * Common Indian pathology analyzer abbreviations mapped to canonical parameter keywords.
 * Specific qualifiers (e.g. "non-hdl", "free t3", "urine creatinine") are guarded below.
 */
const PARAMETER_ALIASES: ReadonlyArray<[RegExp, string[]]> = [
  [/hemoglobin|^hb\b|\bhgb\b/i, ["hemoglobin", "hgb", "hb"]],
  [
    /total leukocyte|\btlc\b|\bwbc\b/i,
    ["total leukocyte count", "total leukocyte", "wbc", "tlc", "leukocyte", "leucocyte"],
  ],
  [/red blood cell|\brbc\b/i, ["red blood cell", "rbc", "erythrocyte"]],
  [/packed cell volume|\bpcv\b|\bhct\b/i, ["packed cell volume", "hematocrit", "haematocrit", "hct", "pcv"]],
  [/\bmcv\b/i, ["mcv"]],
  [/\bmch\b(?!c)/i, ["mch"]],
  [/\bmchc\b/i, ["mchc"]],
  [/platelet|\bplt\b/i, ["platelet count", "platelets", "platelet", "plt"]],
  [/neutrophil/i, ["neutrophils", "neutrophil", "neut", "gran", "poly"]],
  [/lymphocyte/i, ["lymphocytes", "lymphocyte", "lymph"]],
  [/monocyte/i, ["monocytes", "monocyte", "mono"]],
  [/eosinophil/i, ["eosinophils", "eosinophil", "eos"]],
  [/basophil/i, ["basophils", "basophil", "baso"]],
  [/total bilirubin/i, ["total bilirubin", "bilirubin total", "t.bil", "tbil"]],
  [/direct.*bilirubin/i, ["direct bilirubin", "conjugated bilirubin", "d.bil", "dbil"]],
  [/indirect.*bilirubin/i, ["indirect bilirubin", "i.bil", "ibil"]],
  [/sgot|\bast\b/i, ["sgot", "ast"]],
  [/sgpt|\balt\b/i, ["sgpt", "alt"]],
  [/alkaline phosphatase|\balp\b/i, ["alkaline phosphatase", "alp"]],
  [/total protein/i, ["total protein", "t.protein"]],
  [/urine.*protein|protein.*albumin/i, ["urine protein", "urine albumin"]],
  [/^albumin\b|serum albumin/i, ["serum albumin", "s.albumin", "albumin"]],
  [/globulin/i, ["globulin", "glob"]],
  [/blood urea(?! nitrogen)/i, ["blood urea", "urea"]],
  [/\bbun\b/i, ["blood urea nitrogen", "bun"]],
  [/serum creatinine|^creatinine\b/i, ["serum creatinine", "s.creatinine", "s.creat", "creatinine", "creat"]],
  [/uric acid/i, ["uric acid", "uric"]],
  [/sodium/i, ["sodium", "na+"]],
  [/potassium/i, ["potassium", "k+"]],
  [/chloride/i, ["chloride", "cl-"]],
  [/total cholesterol/i, ["total cholesterol", "cholesterol total", "s.cholesterol"]],
  [/triglyceride/i, ["triglycerides", "triglyceride", "trig", "tg"]],
  [/\bnon[-\s]?hdl\b/i, ["non-hdl cholesterol", "non hdl cholesterol", "non-hdl", "non hdl"]],
  [/(?<!non[-\s])\bhdl\b/i, ["hdl cholesterol", "hdl"]],
  [/(?<!v)\bldl\b/i, ["ldl cholesterol", "ldl"]],
  [/\bvldl\b/i, ["vldl cholesterol", "vldl"]],
  [/\btsh\b/i, ["tsh"]],
  [/free t3|\bft3\b/i, ["free t3", "ft3"]],
  [/free t4|\bft4\b/i, ["free t4", "ft4"]],
  [/(?<!free )\btotal t3\b|(?<!free )\bt3\b/i, ["total t3", "t3"]],
  [/(?<!free )\btotal t4\b|(?<!free )\bt4\b/i, ["total t4", "t4"]],
  [/hba1c/i, ["hba1c", "a1c", "glycated hemoglobin"]],
  [/glucose.*fasting|\bfbs\b/i, ["fasting blood sugar", "glucose fasting", "fasting glucose", "fbs"]],
  [/glucose.*post|\bppbs\b/i, ["post prandial", "glucose pp", "pp sugar", "ppbs"]],
  [/glucose.*random|\brbs\b/i, ["random blood sugar", "random glucose", "rbs"]],
  [/\besr\b/i, ["esr"]],
  [/specific gravity/i, ["specific gravity", "sp.gr", "sg"]],
  [/\bph\b/i, ["ph"]],
  [/salmonella typhi\s*['"]?o['"]?/i, ["salmonella typhi o", "s.typhi o", "typhi o"]],
  [/salmonella typhi\s*['"]?h['"]?/i, ["salmonella typhi h", "s.typhi h", "typhi h"]],
];

function getAliasesForRow(parameter: string): string[] {
  const aliases: string[] = [];
  const lower = parameter.toLowerCase();
  const baseName = lower.replace(/\([^)]*\)/g, "").trim();
  if (baseName.length >= 2) aliases.push(baseName);
  for (const [pattern, extras] of PARAMETER_ALIASES) {
    if (pattern.test(lower)) {
      aliases.push(...extras);
    }
  }
  return Array.from(new Set(aliases)).sort((a, b) => b.length - a.length);
}

function isIncompatibleLine(rowParamLower: string, lineLower: string): boolean {
  // Prevent HDL/LDL/VLDL/Non-HDL lines from populating Total Cholesterol or HDL.
  if (
    rowParamLower.includes("total cholesterol") &&
    /\b(hdl|ldl|vldl|ratio|non[-\s]?hdl)\b/i.test(lineLower)
  ) {
    return true;
  }
  if (
    /\bhdl\b/i.test(rowParamLower) &&
    !/non[-\s]?hdl/i.test(rowParamLower) &&
    (/\bnon[-\s]?hdl\b/i.test(lineLower) || /\bratio\b/i.test(lineLower))
  ) {
    return true;
  }
  // Prevent Free T3/T4 from populating Total T3/T4.
  if (
    /\b(t3|t4)\b/i.test(rowParamLower) &&
    !/\bfree\b/i.test(rowParamLower) &&
    /\b(free|ft3|ft4)\b/i.test(lineLower)
  ) {
    return true;
  }
  // Prevent urine vs serum cross-mapping (e.g. Urine Creatinine -> Serum Creatinine, Urine WBC -> Blood TLC).
  const rowIsUrine = /\b(urine|hpf|pus)\b/i.test(rowParamLower);
  const lineIsUrine = /\b(urine|\/hpf|per hpf)\b/i.test(lineLower);
  if (rowIsUrine !== lineIsUrine && /\b(albumin|protein|creatinine|wbc|tlc|rbc)\b/i.test(rowParamLower)) {
    return true;
  }
  // Prevent serum albumin from populating urine protein (albumin).
  if (
    /\burine\b/i.test(rowParamLower) &&
    /\bserum\b/i.test(lineLower)
  ) {
    return true;
  }
  return false;
}

/**
 * Matches raw PDF / scanned text lines against structured report rows.
 * - Matches `1:N` titres before plain numbers
 * - Captures full multi-digit integers (`125000`, `11400`, `8500`) without truncating
 * - Preserves negative signs (`-1.5`)
 * - Rejects lines containing only reference intervals (`13.0 - 17.0`)
 * - Defaults `review` confidence rows to `accepted: false` so humans opt in
 */
export function matchExtractedTextToRows(
  rawText: string,
  rows: ReadonlyArray<StructuredReportRow>
): OcrCandidateMatch[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter((l) => l.length >= 3);

  const matches: OcrCandidateMatch[] = [];
  const usedRowIds = new Set<string>();

  for (const row of rows) {
    if (usedRowIds.has(row.id)) continue;
    const rowParamLower = row.parameter.toLowerCase();
    const aliases = getAliasesForRow(row.parameter);
    let bestLine: string | null = null;
    let bestValue: string | null = null;
    let bestConfidence: "high" | "review" = "review";

    for (const line of lines) {
      const lower = line.toLowerCase();
      if (isIncompatibleLine(rowParamLower, lower)) continue;

      let matchedAlias: string | null = null;
      let afterAlias = "";
      for (const alias of aliases) {
        const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const re = new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, "i");
        const hit = re.exec(lower);
        if (hit) {
          matchedAlias = alias;
          afterAlias = line.slice(hit.index + hit[0].length);
          // If trailing boundary char was e.g. `:`, `=`, or `-`, keep it out only if not negative sign
          if (hit[0].endsWith("-") && /^\d/.test(afterAlias)) {
            afterAlias = `-${afterAlias}`;
          }
          break;
        }
      }
      if (!matchedAlias) continue;

      // Do NOT treat `-` as a delimiter so negative numbers like `-1.5` survive intact.
      const trimmedAfter = afterAlias.replace(/^\s*[:=|\u2013\u2014]*\s*/, "");
      // Reject bare ordinal/duration tokens right after alias (e.g. "1st hr", "2hr").
      if (/^\d{1,2}(?:st|nd|rd|th|hr)\b/i.test(trimmedAfter)) continue;

      // Match titres (`1:160`) FIRST, then signed/grouped/un-grouped numbers with boundary guard.
      const valMatch =
        /^(1:\d{2,5}|[<>≤≥]?\s*-?(?:\d{1,3}(?:,\d{2,3})+(?:\.\d+)?|\d+(?:\.\d+)?)(?![\d,:]))/.exec(
          trimmedAfter
        );
      if (!valMatch) continue;

      const restAfterValue = trimmedAfter.slice(valMatch[0].length);
      // Skip blank-result reference lines like "Hemoglobin 13.0 - 17.0 g/dL"
      if (/^\s*[-–—]\s*\d/.test(restAfterValue)) continue;

      const candidate = valMatch[1].replace(/\s+/g, "");
      const isCleanSingleValue =
        trimmedAfter.length > 0 &&
        /^[a-z0-9.\-–—\s/%µμ,:<>≤≥]+$/i.test(trimmedAfter) &&
        !line.includes("?");

      const isHigh = matchedAlias.length >= 3 && isCleanSingleValue;
      bestLine = line;
      bestValue = candidate;
      bestConfidence = isHigh ? "high" : "review";
      break;
    }

    if (bestLine && bestValue) {
      usedRowIds.add(row.id);
      matches.push({
        rowId: row.id,
        parameter: row.parameter,
        extractedValue: bestValue,
        unit: row.unit,
        confidence: bestConfidence,
        rawLine: bestLine,
        accepted: bestConfidence === "high",
      });
    }
  }

  return matches;
}

/**
 * Lazy-loaded browser text extractor for PDFs (digital text via `pdfjs-dist`,
 * falling back to `tesseract.js` on scanned/image PDFs and photos).
 */
export async function extractTextOffline(
  fileUrl: string,
  mimeType: string,
  onProgress?: (label: string) => void
): Promise<{ text: string; method: "pdf-text" | "ocr"; pageImageUrl?: string }> {
  if (mimeType === "application/pdf") {
    onProgress?.("Loading PDF reader...");
    const [pdfjsLib, workerUrlMod] = await Promise.all([
      import("pdfjs-dist"),
      import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
    ]);
    pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrlMod.default;

    const response = await fetch(fileUrl);
    const buf = await response.arrayBuffer();
    const doc = await pdfjsLib.getDocument({ data: buf }).promise;
    const pageCount = Math.min(doc.numPages, 3);
    const textChunks: string[] = [];

    for (let p = 1; p <= pageCount; p++) {
      onProgress?.(`Reading PDF page ${p} of ${pageCount}...`);
      const page = await doc.getPage(p);
      const content = await page.getTextContent();
      const byRow = new Map<number, Array<{ x: number; str: string }>>();
      for (const item of content.items) {
        if (!("str" in item) || !item.str.trim()) continue;
        const y = Math.round(item.transform[5] / 4) * 4;
        const x = item.transform[4];
        const bucket = byRow.get(y);
        if (bucket) bucket.push({ x, str: item.str });
        else byRow.set(y, [{ x, str: item.str }]);
      }
      const sortedYs = Array.from(byRow.keys()).sort((a, b) => b - a);
      for (const y of sortedYs) {
        const line = byRow
          .get(y)!
          .sort((a, b) => a.x - b.x)
          .map((t) => t.str)
          .join(" ");
        textChunks.push(line);
      }
    }

    const joined = textChunks.join("\n").trim();
    if (joined.length >= 20) {
      return { text: joined, method: "pdf-text" };
    }

    onProgress?.("Scanned PDF detected — preparing image reader...");
    const page1 = await doc.getPage(1);
    const viewport = page1.getViewport({ scale: 2 });
    const canvas = document.createElement("canvas");
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas context unavailable.");
    await page1.render({ canvasContext: ctx, viewport, canvas }).promise;
    const dataUrl = canvas.toDataURL("image/png");

    onProgress?.("Reading scanned text (first run downloads English language data)...");
    const { createWorker } = await import("tesseract.js");
    const worker = await createWorker("eng");
    try {
      const res = await worker.recognize(dataUrl);
      return { text: res.data.text, method: "ocr", pageImageUrl: dataUrl };
    } finally {
      await worker.terminate();
    }
  }

  onProgress?.("Reading image text (first run downloads English language data)...");
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker("eng");
  try {
    const res = await worker.recognize(fileUrl);
    return { text: res.data.text, method: "ocr" };
  } finally {
    await worker.terminate();
  }
}
