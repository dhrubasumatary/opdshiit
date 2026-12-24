import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve("src");

const RULES = [
  { name: "hardcoded hex color", regex: /#[0-9A-Fa-f]{3,8}\b/g },
  { name: "arbitrary pixel radius", regex: /rounded-\[\d+px\]/g },
  { name: "arbitrary pixel text size", regex: /text-\[\d+px\]/g },
  { name: "arbitrary pixel height", regex: /\bh-\[\d+px\]/g },
  { name: "arbitrary shadow", regex: /shadow-\[/g },
  { name: "window.confirm", regex: /\bwindow\.confirm\s*\(/g },
];

const RAW_HTML_TAGS = [
  { name: "raw <button>", regex: /<button\b/g },
  { name: "raw <input>", regex: /<input\b/g },
  { name: "raw <textarea>", regex: /<textarea\b/g },
  { name: "raw <select>", regex: /<select\b/g },
  { name: "raw <table>", regex: /<table\b/g },
];

function walk(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walk(full));
    } else if (entry.name.endsWith(".tsx")) {
      results.push(full);
    }
  }
  return results;
}

const violations = [];

for (const file of walk(ROOT)) {
  const rel = path.relative(process.cwd(), file).replace(/\\/g, "/");
  const isUiPrimitive = rel.startsWith("src/components/ui/");
  const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);

  lines.forEach((line, idx) => {
    const trimmed = line.trim();
    if (trimmed.startsWith("//") || trimmed.startsWith("*")) return;

    for (const rule of RULES) {
      if (rule.regex.test(line)) {
        violations.push(`${rel}:${idx + 1} — ${rule.name}: ${trimmed}`);
      }
      rule.regex.lastIndex = 0;
    }

    if (!isUiPrimitive) {
      // Allow template HTML strings containing <table> inside quotes and the
      // repeating A4 print-pagination frame table (ui/table's overflow wrapper breaks print thead repeat).
      if (rel === "src/components/ReportPrintSheet.tsx" && line.includes("opd-doc-packet-frame")) {
        return;
      }
      const withoutStringLiterals = line.replace(/"[^"]*"|'[^']*'/g, '""');
      for (const rule of RAW_HTML_TAGS) {
        if (rule.regex.test(withoutStringLiterals)) {
          violations.push(`${rel}:${idx + 1} — ${rule.name}: ${trimmed}`);
        }
        rule.regex.lastIndex = 0;
      }
    }
  });
}

if (violations.length > 0) {
  console.error(`UI lint failed (${violations.length} violation(s)):`);
  for (const v of violations) {
    console.error(`  ${v}`);
  }
  process.exit(1);
}

console.log("UI lint passed: 0 violations across src/**/*.tsx");
