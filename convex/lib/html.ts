/**
 * Conservative allowlist HTML sanitizer for clinical report templates and findings.
 * Strips script/style/iframe/object/embed/svg blocks, event handlers, and javascript: URLs.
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

const VOID_TAGS = new Set(["br"]);

export function sanitizeReportHtml(raw: string): string {
  // Drop dangerous container elements along with their inner content.
  let cleaned = raw.replace(
    /<\s*(script|style|iframe|object|embed|svg|math|form|input|button)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi,
    ""
  );
  // Drop self-closing dangerous elements.
  cleaned = cleaned.replace(
    /<\s*(script|style|iframe|object|embed|svg|math|form|input|button|img|link|meta)[^>]*\/?\s*>/gi,
    ""
  );

  // Filter all remaining tags against ALLOWED_TAGS and strip unsafe attributes.
  cleaned = cleaned.replace(
    /<\s*(\/?)\s*([a-zA-Z0-9-]+)([^>]*)>/g,
    (_match, slash: string, rawTag: string, rawAttrs: string) => {
      const tag = rawTag.toLowerCase();
      if (!ALLOWED_TAGS.has(tag)) {
        return "";
      }
      if (slash === "/") {
        return VOID_TAGS.has(tag) ? "" : `</${tag}>`;
      }
      if (tag === "br") {
        return "<br />";
      }

      // Preserve only safe structural table attributes (colspan, rowspan).
      const safeAttrs: string[] = [];
      if (tag === "th" || tag === "td") {
        const colspanMatch = /\bcolspan\s*=\s*["']?(\d{1,2})["']?/i.exec(rawAttrs);
        if (colspanMatch) {
          safeAttrs.push(`colspan="${colspanMatch[1]}"`);
        }
        const rowspanMatch = /\browspan\s*=\s*["']?(\d{1,2})["']?/i.exec(rawAttrs);
        if (rowspanMatch) {
          safeAttrs.push(`rowspan="${rowspanMatch[1]}"`);
        }
      }

      return safeAttrs.length > 0
        ? `<${tag} ${safeAttrs.join(" ")}>`
        : `<${tag}>`;
    }
  );

  return cleaned.trim();
}

export function hasMeaningfulHtmlContent(html: string): boolean {
  const text = html.replace(/<[^>]+>/g, " ").replace(/&nbsp;/gi, " ").trim();
  return text.length > 0;
}
