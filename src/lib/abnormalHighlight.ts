export type AbnormalFlag = "low" | "high" | null;

/**
 * Parses a numeric result value, allowing optional Indian commas and trailing unit text
 * (e.g. "25 /hpf", "14.2 g/dL") while rejecting ranges like "2-4 /hpf".
 */
export function parseNumericValue(raw: string): number | null {
  const cleaned = raw.trim().replace(/,/g, "");
  if (!cleaned) return null;
  if (/^-?\d+(?:\.\d+)?\s*[–—-]\s*-?\d/.test(cleaned)) return null;
  const match = /^(-?\d+(?:\.\d+)?)(?:\s+[a-zA-Z%µμ/°^0-9]+)?$/.exec(cleaned);
  if (!match) return null;
  const num = Number(match[1]);
  return Number.isFinite(num) ? num : null;
}

/**
 * Selects the matching gender branch from pipe-separated reference intervals.
 * Supports both prefix ("M: 13.0–17.0 | F: 12.0–15.0") and suffix ("> 40 (M) | > 50 (F)") styles.
 */
function selectGenderInterval(
  refText: string,
  gender?: "male" | "female" | "other"
): string {
  if (!refText.includes("|")) return refText;
  const parts = refText.split("|").map((p) => p.trim());
  if (gender === "male") {
    const malePart = parts.find(
      (p) =>
        /^M\s*[:(]/i.test(p) ||
        /\(\s*M(?:ale)?\s*\)\s*$/i.test(p) ||
        /\bMale\s*:/i.test(p)
    );
    if (malePart) return malePart;
  }
  if (gender === "female") {
    const femalePart = parts.find(
      (p) =>
        /^F\s*[:(]/i.test(p) ||
        /\(\s*F(?:emale)?\s*\)\s*$/i.test(p) ||
        /\bFemale\s*:/i.test(p)
    );
    if (femalePart) return femalePart;
  }
  return parts[0];
}

export function isResultAbnormal(
  resultText: string,
  refText: string,
  gender?: "male" | "female" | "other"
): AbnormalFlag {
  const value = parseNumericValue(resultText);
  if (value === null) return null;

  const branch = selectGenderInterval(refText, gender).replace(/,/g, "");

  const rangeMatch =
    /(-?\d+(?:\.\d+)?)\s*[–—-]\s*(-?\d+(?:\.\d+)?)/.exec(branch);
  if (rangeMatch) {
    const min = Number(rangeMatch[1]);
    const max = Number(rangeMatch[2]);
    if (Number.isFinite(min) && Number.isFinite(max) && min <= max) {
      if (value < min) return "low";
      if (value > max) return "high";
      return null;
    }
  }

  const upperMatch = /(?:<|≤|up\s+to)\s*(-?\d+(?:\.\d+)?)/i.exec(branch);
  if (upperMatch) {
    const max = Number(upperMatch[1]);
    if (Number.isFinite(max) && value > max) return "high";
    return null;
  }

  const lowerMatch = /(?:>|≥)\s*(-?\d+(?:\.\d+)?)/.exec(branch);
  if (lowerMatch) {
    const min = Number(lowerMatch[1]);
    if (Number.isFinite(min) && value < min) return "low";
    return null;
  }

  return null;
}

/**
 * Mutates only `data-abnormal` attributes inside a live DOM container
 * (used in SimpleRichEditor without touching cursor selection or child nodes).
 * Supports both 4-column (`Parameter | Result | Unit | Reference`)
 * and 3-column (`Parameter | Result | Reference`, e.g. Urine R/E) tables.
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

/**
 * Deterministically annotates sanitized HTML for read-only views and A4 print
 * previews so abnormal flags stay consistent without ever storing style attributes.
 */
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
