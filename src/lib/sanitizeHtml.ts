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
  let cleaned = raw.replace(
    /<\s*(script|style|iframe|object|embed|svg|math|form|input|button)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi,
    ""
  );
  cleaned = cleaned.replace(
    /<\s*(script|style|iframe|object|embed|svg|math|form|input|button|img|link|meta)[^>]*\/?\s*>/gi,
    ""
  );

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
