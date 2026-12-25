import { sanitizeReportHtml } from "./sanitizeHtml";

export type StructuredReportRow = {
  id: string;
  parameter: string;
  result: string;
  unit: string;
  reference: string;
};

export type ParsedReportTable = {
  isStructured: boolean;
  headers: string[];
  hasUnitColumn: boolean;
  rows: StructuredReportRow[];
  footerHtml: string;
};

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ");
}

function stripTagsToText(html: string): string {
  return decodeHtmlEntities(html.replace(/<[^>]+>/g, "")).trim();
}

/**
 * Pure (DOM-free) parser for quantitative pathology templates containing a single
 * 4-col (`Parameter | Result | Unit | Reference`) or 3-col (`Parameter | Result | Reference`)
 * table and no narrative headings/lists.
 */
export function parseStructuredReportTable(
  rawHtml: string
): ParsedReportTable | null {
  if (!rawHtml) return null;
  const sanitized = sanitizeReportHtml(rawHtml);

  const tableMatches = sanitized.match(/<table\b[^>]*>[\s\S]*?<\/table>/gi);
  if (!tableMatches || tableMatches.length !== 1) return null;

  const tableHtml = tableMatches[0];
  const tableStart = sanitized.indexOf(tableHtml);
  const beforeTable = sanitized.slice(0, tableStart).trim();
  const afterTable = sanitized.slice(tableStart + tableHtml.length).trim();

  if (beforeTable.length > 0 && /<(?:h[234]|ul|ol|p)\b/i.test(beforeTable)) {
    return null;
  }
  if (/<(?:h[234]|ul|ol)\b/i.test(afterTable)) {
    return null;
  }

  const theadMatch = /<thead\b[^>]*>([\s\S]*?)<\/thead>/i.exec(tableHtml);
  const headerCells = theadMatch
    ? Array.from(theadMatch[1].matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/gi)).map(
        (m) => stripTagsToText(m[1])
      )
    : [];

  const tbodyMatch = /<tbody\b[^>]*>([\s\S]*?)<\/tbody>/i.exec(tableHtml);
  const bodySource = tbodyMatch ? tbodyMatch[1] : tableHtml;
  const rowMatches = Array.from(
    bodySource.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)
  );
  if (rowMatches.length === 0) return null;

  const parsedCellsPerRow = rowMatches.map((m) =>
    Array.from(m[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)).map((c) =>
      stripTagsToText(c[1])
    )
  ).filter((cells) => cells.length > 0);

  if (parsedCellsPerRow.length === 0) return null;

  const colCount = headerCells.length || parsedCellsPerRow[0].length;
  if (colCount !== 3 && colCount !== 4) return null;

  const hasUnitColumn = colCount === 4;
  const rows: StructuredReportRow[] = [];

  for (let idx = 0; idx < parsedCellsPerRow.length; idx++) {
    const cells = parsedCellsPerRow[idx];
    if (cells.length !== colCount) return null;
    const parameter = cells[0];
    const result = cells[1];
    const unit = hasUnitColumn ? cells[2] : "";
    const reference = hasUnitColumn ? cells[3] : cells[2];
    if (!parameter) return null;
    rows.push({
      id: `row-${idx}`,
      parameter,
      result,
      unit,
      reference,
    });
  }

  return {
    isStructured: true,
    headers:
      headerCells.length === colCount
        ? headerCells
        : hasUnitColumn
          ? ["Parameter", "Result", "Unit", "Reference"]
          : ["Parameter", "Result", "Reference"],
    hasUnitColumn,
    rows,
    footerHtml: afterTable,
  };
}

/**
 * Serializes edited `ResultRowsGrid` rows back into clean HTML identical in
 * structure to seeded clinical templates (compatible with abnormal highlighting and A4 print).
 */
export function serializeStructuredReportTable(
  parsed: ParsedReportTable,
  rows: ReadonlyArray<StructuredReportRow>
): string {
  const ths = parsed.headers.map((h) => `<th>${escapeHtml(h)}</th>`).join("");
  const trs = rows
    .map((row) => {
      const cells = parsed.hasUnitColumn
        ? [row.parameter, row.result, row.unit, row.reference]
        : [row.parameter, row.result, row.reference];
      return `<tr>${cells.map((c) => `<td>${escapeHtml(c)}</td>`).join("")}</tr>`;
    })
    .join("\n");

  const tableHtml = `<table>\n<thead><tr>${ths}</tr></thead>\n<tbody>\n${trs}\n</tbody>\n</table>`;
  return parsed.footerHtml ? `${tableHtml}\n${parsed.footerHtml}` : tableHtml;
}
