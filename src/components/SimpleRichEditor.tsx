import { useEffect, useRef } from "react";
import {
  stripEditorVisualAttrs,
  updateAbnormalHighlights,
} from "../lib/abnormalHighlight";
import { sanitizeReportHtml } from "../lib/sanitizeHtml";
import { cn } from "../lib/utils";

/**
 * Simple, dependency-free rich text editor supporting tables (for blood tests)
 * and structured narrative headings (for histopathology & ultrasound).
 */
export function SimpleRichEditor({
  value,
  onChange,
  readOnly = false,
  minHeightClass = "min-h-[280px]",
  ariaLabel = "Report content",
  patientGender,
}: {
  value: string;
  onChange: (html: string) => void;
  readOnly?: boolean;
  minHeightClass?: string;
  ariaLabel?: string;
  patientGender?: "male" | "female" | "other";
}) {
  const editorRef = useRef<HTMLDivElement>(null);
  const lastExternalValue = useRef<string>(value);

  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    const sanitized = sanitizeReportHtml(value);
    const currentClean = stripEditorVisualAttrs(el.innerHTML);
    if (currentClean !== sanitized && value !== lastExternalValue.current) {
      el.innerHTML = sanitized;
      lastExternalValue.current = value;
    } else if (currentClean === "" && sanitized !== "") {
      el.innerHTML = sanitized;
      lastExternalValue.current = value;
    }
    updateAbnormalHighlights(el, patientGender);
  }, [value, patientGender]);

  function exec(command: string, commandValue?: string) {
    if (readOnly) return;
    editorRef.current?.focus();
    document.execCommand(command, false, commandValue);
    emitChange();
  }

  function insertTableRow() {
    if (readOnly || !editorRef.current) return;
    const table = editorRef.current.querySelector("table tbody, table");
    if (!table) {
      exec(
        "insertHTML",
        "<table><thead><tr><th>Parameter</th><th>Result</th><th>Unit</th><th>Reference</th></tr></thead><tbody><tr><td></td><td></td><td></td><td></td></tr></tbody></table>"
      );
      return;
    }
    const lastRow = table.querySelector("tr:last-child");
    const colCount = lastRow ? lastRow.children.length : 4;
    const tr = document.createElement("tr");
    for (let i = 0; i < colCount; i++) {
      tr.appendChild(document.createElement("td"));
    }
    table.appendChild(tr);
    emitChange();
  }

  function selectContents(node: HTMLElement) {
    const selection = window.getSelection();
    if (!selection) return;
    const range = document.createRange();
    range.selectNodeContents(node);
    selection.removeAllRanges();
    selection.addRange(range);
  }

  function findEnclosingCell(): HTMLTableCellElement | null {
    const el = editorRef.current;
    const selection = window.getSelection();
    if (!el || !selection || !selection.anchorNode) return null;
    const anchor =
      selection.anchorNode.nodeType === Node.ELEMENT_NODE
        ? (selection.anchorNode as HTMLElement)
        : selection.anchorNode.parentElement;
    if (!anchor || !el.contains(anchor)) return null;
    const cell = anchor.closest("td, th") as HTMLTableCellElement | null;
    return cell && el.contains(cell) ? cell : null;
  }

  function handlePaste(event: React.ClipboardEvent<HTMLDivElement>) {
    if (readOnly) return;
    event.preventDefault();
    const plain = event.clipboardData.getData("text/plain");
    if (plain) {
      document.execCommand("insertText", false, plain);
      emitChange();
    }
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (readOnly) return;
    const cell = findEnclosingCell();
    if (!cell) return;

    // Keep Ctrl+A / Cmd+A scoped to the active table cell instead of wiping the whole report.
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "a") {
      event.preventDefault();
      selectContents(cell);
      return;
    }

    if (event.key === "Tab") {
      const table = cell.closest("table");
      if (!table) return;
      event.preventDefault();
      const cells = Array.from(table.querySelectorAll<HTMLTableCellElement>("td, th"));
      const idx = cells.indexOf(cell);
      if (idx === -1) return;

      if (event.shiftKey) {
        if (idx > 0) {
          selectContents(cells[idx - 1]);
        }
        return;
      }

      if (idx + 1 < cells.length) {
        selectContents(cells[idx + 1]);
        return;
      }

      // Tabbing past the final cell appends a new row and focuses its first cell.
      const tbody = table.querySelector("tbody") ?? table;
      const lastRow = tbody.querySelector("tr:last-child");
      const colCount = lastRow ? lastRow.children.length : 4;
      const tr = document.createElement("tr");
      for (let i = 0; i < colCount; i++) {
        tr.appendChild(document.createElement("td"));
      }
      tbody.appendChild(tr);
      emitChange();
      const firstNewCell = tr.querySelector("td");
      if (firstNewCell) selectContents(firstNewCell);
    }
  }

  function emitChange() {
    const el = editorRef.current;
    if (!el) return;
    // Apply visual-only abnormal-value cue in the DOM, while keeping saved HTML clean.
    updateAbnormalHighlights(el, patientGender);
    const next = stripEditorVisualAttrs(el.innerHTML);
    lastExternalValue.current = next;
    onChange(next);
  }

  return (
    <div className="overflow-hidden rounded-[8px] border border-[#E8E5DF] bg-white">
      {!readOnly && (
        <div
          className="flex flex-wrap items-center gap-1 border-b border-[#E8E5DF] bg-[#F2F0EC] px-2.5 py-1.5"
          role="toolbar"
          aria-label="Formatting toolbar"
        >
          <ToolbarButton label="Bold" onClick={() => exec("bold")}>
            <strong>B</strong>
          </ToolbarButton>
          <ToolbarButton label="Italic" onClick={() => exec("italic")}>
            <em>I</em>
          </ToolbarButton>
          <ToolbarButton label="Underline" onClick={() => exec("underline")}>
            <span className="underline">U</span>
          </ToolbarButton>
          <span aria-hidden="true" className="mx-1 h-4 w-px bg-[#DDDAD0]" />
          <ToolbarButton label="Heading" onClick={() => exec("formatBlock", "h3")}>
            H3
          </ToolbarButton>
          <ToolbarButton label="Paragraph" onClick={() => exec("formatBlock", "p")}>
            P
          </ToolbarButton>
          <ToolbarButton
            label="Bullet list"
            onClick={() => exec("insertUnorderedList")}
          >
            List
          </ToolbarButton>
          <ToolbarButton label="Add table row" onClick={insertTableRow}>
            + Row
          </ToolbarButton>
        </div>
      )}

      <div
        ref={editorRef}
        contentEditable={!readOnly}
        suppressContentEditableWarning
        aria-label={ariaLabel}
        role="textbox"
        aria-multiline="true"
        onInput={emitChange}
        onPaste={handlePaste}
        onKeyDown={handleKeyDown}
        className={cn(
          "opd-report-body p-5 focus-visible:outline-none focus-visible:shadow-[inset_0_0_0_2px_#1F5C58]",
          minHeightClass,
          readOnly && "bg-[#FCFBFA]"
        )}
      />
    </div>
  );
}

function ToolbarButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className="h-7 rounded-[5px] px-2 text-[12px] font-medium text-[#57534E] transition-colors duration-[120ms] hover:bg-white hover:text-[#1C1917] cursor-pointer"
    >
      {children}
    </button>
  );
}
