/**
 * Strict character-by-character allowlist HTML sanitizer for clinical reports.
 * - Immune to nested-tag regex bypasses (e.g. `<<<x>y>img onerror=...>`)
 * - Preserves clinical `<5`, `>10`, `WBC < 5000` by entity-escaping stray `<` / `>`
 * - Drops dangerous container tags along with their inner content
 * - Keeps only numeric `colspan` / `rowspan` on `td` / `th`
 */
const ALLOWED_TAGS = new Set([
  "h2",
  "h3",
  "h4",
  "p",
  "br",
  "strong",
  "b",
  "em",
  "i",
  "u",
  "ul",
  "ol",
  "li",
  "table",
  "thead",
  "tbody",
  "tr",
  "th",
  "td",
  "div",
  "span",
]);

const DROP_CONTAINER_TAGS = new Set([
  "script",
  "style",
  "iframe",
  "object",
  "embed",
  "svg",
  "math",
  "form",
  "textarea",
  "select",
  "noscript",
  "template",
]);

const VOID_TAGS = new Set(["br"]);

function isAsciiLetter(ch: string): boolean {
  return (ch >= "a" && ch <= "z") || (ch >= "A" && ch <= "Z");
}

function isTagNameChar(ch: string): boolean {
  return (
    isAsciiLetter(ch) || (ch >= "0" && ch <= "9") || ch === "-"
  );
}

function findTagEnd(raw: string, startIndex: number): number {
  let quote: string | null = null;
  for (let i = startIndex; i < raw.length; i++) {
    const ch = raw[i];
    if (quote) {
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === ">") {
      return i;
    }
  }
  return -1;
}

function findClosingTagEnd(lower: string, fromIndex: number, tag: string): number {
  const needle = `</${tag}`;
  let idx = fromIndex;
  while (idx < lower.length) {
    const pos = lower.indexOf(needle, idx);
    if (pos === -1) return lower.length;
    const after = pos + needle.length;
    const nextCh = lower[after];
    if (
      nextCh === ">" ||
      nextCh === " " ||
      nextCh === "\t" ||
      nextCh === "\n" ||
      nextCh === "\r" ||
      nextCh === "/"
    ) {
      const end = lower.indexOf(">", after);
      return end === -1 ? lower.length : end + 1;
    }
    idx = after;
  }
  return lower.length;
}

function readSafeTableAttrs(rawAttrs: string): string[] {
  const safeAttrs: string[] = [];
  const colspanMatch = /\bcolspan\s*=\s*(?:"(\d{1,2})"|'(\d{1,2})'|(\d{1,2}))/i.exec(
    rawAttrs
  );
  const colspanVal = Number(
    colspanMatch?.[1] ?? colspanMatch?.[2] ?? colspanMatch?.[3] ?? ""
  );
  if (Number.isInteger(colspanVal) && colspanVal >= 1 && colspanVal <= 20) {
    safeAttrs.push(`colspan="${colspanVal}"`);
  }
  const rowspanMatch = /\browspan\s*=\s*(?:"(\d{1,2})"|'(\d{1,2})'|(\d{1,2}))/i.exec(
    rawAttrs
  );
  const rowspanVal = Number(
    rowspanMatch?.[1] ?? rowspanMatch?.[2] ?? rowspanMatch?.[3] ?? ""
  );
  if (Number.isInteger(rowspanVal) && rowspanVal >= 1 && rowspanVal <= 20) {
    safeAttrs.push(`rowspan="${rowspanVal}"`);
  }
  return safeAttrs;
}

export function sanitizeReportHtml(raw: string): string {
  const lower = raw.toLowerCase();
  let out = "";
  let i = 0;

  while (i < raw.length) {
    const ch = raw[i];

    if (ch === ">") {
      out += "&gt;";
      i += 1;
      continue;
    }

    if (ch !== "<") {
      out += ch;
      i += 1;
      continue;
    }

    // HTML comment <!-- ... -->
    if (raw.startsWith("<!--", i)) {
      const endComment = raw.indexOf("-->", i + 4);
      i = endComment === -1 ? raw.length : endComment + 3;
      continue;
    }

    // Parse optional closing slash + ASCII tag name.
    let pos = i + 1;
    let isClosing = false;
    if (raw[pos] === "/") {
      isClosing = true;
      pos += 1;
    }
    if (pos >= raw.length || !isAsciiLetter(raw[pos])) {
      // Clinical text such as `<5` or `< 5000` — preserve safely.
      out += "&lt;";
      i += 1;
      continue;
    }

    const nameStart = pos;
    while (pos < raw.length && isTagNameChar(raw[pos])) {
      pos += 1;
    }
    const tag = raw.slice(nameStart, pos).toLowerCase();
    const afterName = raw[pos];
    if (
      afterName !== undefined &&
      afterName !== ">" &&
      afterName !== "/" &&
      afterName !== " " &&
      afterName !== "\t" &&
      afterName !== "\n" &&
      afterName !== "\r"
    ) {
      out += "&lt;";
      i += 1;
      continue;
    }

    const tagEnd = findTagEnd(raw, pos);
    if (tagEnd === -1) {
      out += "&lt;";
      i += 1;
      continue;
    }

    const rawAttrs = raw.slice(pos, tagEnd);
    const selfClosing = /\/\s*$/.test(rawAttrs);

    if (!isClosing && DROP_CONTAINER_TAGS.has(tag)) {
      if (selfClosing) {
        i = tagEnd + 1;
      } else {
        i = findClosingTagEnd(lower, tagEnd + 1, tag);
      }
      continue;
    }

    if (!ALLOWED_TAGS.has(tag)) {
      i = tagEnd + 1;
      continue;
    }

    if (isClosing) {
      out += VOID_TAGS.has(tag) ? "" : `</${tag}>`;
    } else if (tag === "br") {
      out += "<br />";
    } else if (tag === "th" || tag === "td") {
      const safeAttrs = readSafeTableAttrs(rawAttrs);
      out += safeAttrs.length > 0 ? `<${tag} ${safeAttrs.join(" ")}>` : `<${tag}>`;
    } else {
      out += `<${tag}>`;
    }

    i = tagEnd + 1;
  }

  return out.trim();
}

export function hasMeaningfulHtmlContent(html: string): boolean {
  const text = html.replace(/<[^>]+>/g, " ").replace(/&nbsp;/gi, " ").trim();
  return text.length > 0;
}

/**
 * Ensures single-table 3/4-column lab reports have at least one non-empty Result cell (`td[1]`),
 * preventing blank templates from being saved/signed off via direct API calls.
 */
export function hasFilledStructuredResult(sanitizedHtml: string): boolean {
  const tableMatches = sanitizedHtml.match(/<table\b[^>]*>[\s\S]*?<\/table>/gi);
  if (!tableMatches || tableMatches.length !== 1) {
    return hasMeaningfulHtmlContent(sanitizedHtml);
  }
  const tbodyMatch = /<tbody\b[^>]*>([\s\S]*?)<\/tbody>/i.exec(tableMatches[0]);
  const section = tbodyMatch ? tbodyMatch[1] : tableMatches[0];
  const rowMatches = section.match(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi) ?? [];

  let structuredRowCount = 0;
  let filledRowCount = 0;
  for (const rowHtml of rowMatches) {
    const tdMatches = rowHtml.match(/<td\b[^>]*>([\s\S]*?)<\/td>/gi);
    if (!tdMatches) continue;
    if (tdMatches.length === 3 || tdMatches.length === 4) {
      structuredRowCount += 1;
      const resultInner = tdMatches[1]
        .replace(/^<td\b[^>]*>/i, "")
        .replace(/<\/td>$/i, "");
      if (hasMeaningfulHtmlContent(resultInner)) {
        filledRowCount += 1;
      }
    }
  }

  if (structuredRowCount === 0) {
    return hasMeaningfulHtmlContent(sanitizedHtml);
  }
  return filledRowCount > 0;
}
