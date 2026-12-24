export type AbnormalFlag = "low" | "high" | null;

export function parseNumericValue(raw: string): number | null {
  const cleaned = raw.trim().replace(/,/g, "");
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

function selectGenderInterval(
  refText: string,
  gender?: "male" | "female" | "other"
): string {
  if (!refText.includes("|")) return refText;
  const parts = refText.split("|").map((p) => p.trim());
  if (gender === "male") {
    const malePart = parts.find((p) => /^M\s*:/i.test(p));
    if (malePart) return malePart;
  }
  if (gender === "female") {
    const femalePart = parts.find((p) => /^F\s*:/i.test(p));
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
 */
export function updateAbnormalHighlights(
  container: ParentNode | null,
  gender?: "male" | "female" | "other"
): void {
  if (!container) return;
  const rows = container.querySelectorAll("tbody tr");
  rows.forEach((row) => {
    const cells = row.querySelectorAll("td");
    if (cells.length !== 4) return;
    const resultCell = cells[1];
    const refCell = cells[3];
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
