export type AbnormalFlag = "low" | "high" | null;

/**
 * Parses a numeric result value, allowing optional Indian commas, compact units
 * (e.g. "10.0%", "25 /hpf", "14.2 g/dL"), and strict `<` / `>` prefixes (`>1000`).
 * Rejects hyphenated ranges like "2-4 /hpf" (handled separately in `isResultAbnormal`).
 */
export function parseNumericValue(raw: string): number | null {
  const cleaned = raw.trim().replace(/,/g, "");
  if (!cleaned) return null;
  if (/^-?\d+(?:\.\d+)?\s*[–—-]\s*-?\d/.test(cleaned)) return null;
  const match = /^(?:[<>≤≥]\s*)?(-?\d+(?:\.\d+)?)(?:\s*[a-zA-Z%µμ/°^0-9]+)?$/.exec(
    cleaned
  );
  if (!match) return null;
  const num = Number(match[1]);
  return Number.isFinite(num) ? num : null;
}

function parseTitreDenominator(raw: string): number | null {
  const match = /^\s*(?:[<>≤≥]\s*)?1\s*:\s*(\d{1,5})\b/.exec(raw);
  if (!match) return null;
  const denom = Number(match[1]);
  return Number.isFinite(denom) && denom > 0 ? denom : null;
}

/**
 * Selects the matching gender branch from pipe-separated reference intervals.
 * Returns null for `gender === "other"` or unspecified when branches are sex-specific,
 * avoiding silently applying the male interval.
 */
function selectGenderInterval(
  refText: string,
  gender?: "male" | "female" | "other"
): string | null {
  if (!refText.includes("|")) return refText;
  const parts = refText.split("|").map((p) => p.trim());
  const isMaleBranch = (p: string) =>
    /^M\s*[:(]/i.test(p) ||
    /\(\s*M(?:ale)?\s*\)\s*$/i.test(p) ||
    /\bMale\s*:/i.test(p);
  const isFemaleBranch = (p: string) =>
    /^F\s*[:(]/i.test(p) ||
    /\(\s*F(?:emale)?\s*\)\s*$/i.test(p) ||
    /\bFemale\s*:/i.test(p);

  if (gender === "male") {
    return parts.find(isMaleBranch) ?? null;
  }
  if (gender === "female") {
    return parts.find(isFemaleBranch) ?? null;
  }
  const hasSexSpecific = parts.some((p) => isMaleBranch(p) || isFemaleBranch(p));
  return hasSexSpecific ? null : parts[0];
}

export function isResultAbnormal(
  resultText: string,
  refText: string,
  gender?: "male" | "female" | "other"
): AbnormalFlag {
  const branchRaw = selectGenderInterval(refText, gender);
  if (branchRaw === null) return null;
  const branch = branchRaw.replace(/,/g, "");

  // 1. Titre comparison (e.g. Widal "1:160" vs "< 1:80" or "≤ 1:40").
  const refTitreMatch = /(<=|>=|<|>|≤|≥|up\s+to)\s*1\s*:\s*(\d{1,5})\b/i.exec(
    branch
  );
  if (refTitreMatch) {
    const valDenom = parseTitreDenominator(resultText);
    if (valDenom === null) return null;
    const op = refTitreMatch[1].toLowerCase().replace(/\s+/g, " ");
    const refDenom = Number(refTitreMatch[2]);
    if (op === "<") return valDenom >= refDenom ? "high" : null;
    if (op === "<=" || op === "≤" || op === "up to") {
      return valDenom > refDenom ? "high" : null;
    }
    if (op === ">") return valDenom <= refDenom ? "low" : null;
    if (op === ">=" || op === "≥") return valDenom < refDenom ? "low" : null;
    return null;
  }

  // 2. Numeric range input (e.g. Urine Pus Cells "20-25" vs "0 - 5").
  const inputRangeMatch =
    /^\s*(-?\d+(?:\.\d+)?)\s*[–—-]\s*(-?\d+(?:\.\d+)?)(?:\s*[a-zA-Z%µμ/°^0-9]+)?\s*$/.exec(
      resultText.replace(/,/g, "")
    );
  const refRangeMatch =
    /(-?\d+(?:\.\d+)?)\s*[–—-]\s*(-?\d+(?:\.\d+)?)/.exec(branch);

  if (inputRangeMatch && refRangeMatch) {
    const lo = Number(inputRangeMatch[1]);
    const hi = Number(inputRangeMatch[2]);
    const min = Number(refRangeMatch[1]);
    const max = Number(refRangeMatch[2]);
    if (
      Number.isFinite(lo) &&
      Number.isFinite(hi) &&
      Number.isFinite(min) &&
      Number.isFinite(max) &&
      min <= max
    ) {
      if (hi > max) return "high";
      if (lo < min) return "low";
      return null;
    }
  }

  const trimmedResult = resultText.trim().replace(/,/g, "");
  const value = parseNumericValue(trimmedResult);
  if (value === null) return null;

  const resIsGt = /^>/.test(trimmedResult);
  const resIsLt = /^</.test(trimmedResult);

  if (refRangeMatch) {
    const min = Number(refRangeMatch[1]);
    const max = Number(refRangeMatch[2]);
    if (Number.isFinite(min) && Number.isFinite(max) && min <= max) {
      if (value < min || (resIsLt && value <= min)) return "low";
      if (value > max || (resIsGt && value >= max)) return "high";
      return null;
    }
  }

  // Strict (<, >) vs inclusive (<=, >=, ≤, ≥, up to) upper threshold.
  const upperMatch = /(<=|<|≤|up\s+to)\s*(-?\d+(?:\.\d+)?)/i.exec(branch);
  if (upperMatch) {
    const op = upperMatch[1].toLowerCase().replace(/\s+/g, " ");
    const max = Number(upperMatch[2]);
    if (Number.isFinite(max)) {
      if (op === "<") {
        if (value >= max) return "high";
      } else if (value > max || (resIsGt && value >= max)) {
        return "high";
      }
    }
    return null;
  }

  const lowerMatch = /(>=|>|≥)\s*(-?\d+(?:\.\d+)?)/.exec(branch);
  if (lowerMatch) {
    const op = lowerMatch[1];
    const min = Number(lowerMatch[2]);
    if (Number.isFinite(min)) {
      if (op === ">") {
        if (value <= min) return "low";
      } else if (value < min || (resIsLt && value <= min)) {
        return "low";
      }
    }
    return null;
  }

  return null;
}

/**
 * Mutates only `data-abnormal` attributes inside a live DOM container.
 * Supports 4-column (`Parameter | Result | Unit | Reference`) and 3-column tables.
 */
export function updateAbnormalHighlights(
  container: ParentNode | null,
  gender?: "male" | "female" | "other"
): void {
  if (!container) return;
  const rows = container.querySelectorAll("tbody tr");
  rows.forEach((row) => {
    const cells = row.querySelectorAll("td");
    let resultCell: HTMLTableCellElement | null = null;
    let refCell: HTMLTableCellElement | null = null;
    if (cells.length === 4) {
      resultCell = cells[1];
      refCell = cells[3];
    } else if (cells.length === 3) {
      resultCell = cells[1];
      refCell = cells[2];
    } else {
      return;
    }
    const flag = isResultAbnormal(
      resultCell.textContent ?? "",
      refCell.textContent ?? "",
      gender
    );
    if (flag) {
      resultCell.dataset.abnormal = flag;
    } else if (resultCell.dataset.abnormal) {
      delete resultCell.dataset.abnormal;
    }
  });
}

export function stripEditorVisualAttrs(html: string): string {
  return html.replace(/\s+data-abnormal="[^"]*"/gi, "");
}

export function applyAbnormalHighlightsToHtml(
  sanitizedHtml: string,
  gender?: "male" | "female" | "other"
): string {
  if (!sanitizedHtml || typeof DOMParser === "undefined") {
    return sanitizedHtml;
  }
  const doc = new DOMParser().parseFromString(sanitizedHtml, "text/html");
  updateAbnormalHighlights(doc.body, gender);
  return doc.body.innerHTML;
}
