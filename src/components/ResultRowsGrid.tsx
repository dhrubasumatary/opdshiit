import { useRef } from "react";
import { AlertTriangle, Check } from "lucide-react";
import { motion } from "motion/react";
import { isResultAbnormal } from "../lib/abnormalHighlight";
import { SPRING_POP } from "../lib/motion";
import type { StructuredReportRow } from "../lib/reportTable";
import { cn } from "../lib/utils";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "./ui/table";

export function ResultRowsGrid({
  headers,
  hasUnitColumn,
  rows,
  patientGender,
  disabled = false,
  reviewRowIds,
  flashRowIds,
  onChangeRow,
  onConfirmReviewRow,
  onConfirmAllReviews,
  onSwitchToFreeText,
}: {
  headers: string[];
  hasUnitColumn: boolean;
  rows: StructuredReportRow[];
  patientGender?: "male" | "female" | "other";
  disabled?: boolean;
  reviewRowIds: ReadonlySet<string>;
  flashRowIds?: ReadonlySet<string>;
  onChangeRow: (rowId: string, nextValue: string) => void;
  onConfirmReviewRow: (rowId: string) => void;
  onConfirmAllReviews: () => void;
  onSwitchToFreeText?: () => void;
}) {
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const hasUnconfirmed = reviewRowIds.size > 0;

  function handleNavKey(
    e: React.KeyboardEvent<HTMLInputElement>,
    index: number
  ) {
    if (e.key === "Enter" || e.key === "ArrowDown") {
      const next = inputRefs.current[index + 1];
      if (next) {
        e.preventDefault();
        next.focus();
        if (e.key === "Enter") next.select();
      }
    } else if (e.key === "ArrowUp") {
      const prev = inputRefs.current[index - 1];
      if (prev) {
        e.preventDefault();
        prev.focus();
      }
    }
  }

  return (
    <div className="max-w-3xl space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span className="tabular-nums">
            {rows.length} parameter{rows.length === 1 ? "" : "s"}
          </span>
          {hasUnconfirmed && (
            <Badge variant="warning" className="gap-1">
              <AlertTriangle className="size-3" />
              {reviewRowIds.size} to verify
            </Badge>
          )}
        </div>

        <div className="flex items-center gap-2">
          {hasUnconfirmed && (
            <Button
              type="button"
              variant="warning"
              size="sm"
              disabled={disabled}
              onClick={onConfirmAllReviews}
            >
              <Check className="size-3.5" />
              Confirm all
            </Button>
          )}
          {onSwitchToFreeText && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={disabled}
              onClick={onSwitchToFreeText}
            >
              Free text
            </Button>
          )}
        </div>
      </div>

      {/* Desktop table (borderless-at-rest inputs, surgical left accent bar) */}
      <div className="hidden border-t border-border/70 sm:block">
        <Table>
          <TableHeader className="bg-transparent">
            <TableRow className="border-b border-border/70 hover:bg-transparent">
              <TableHead className="h-8 pl-2 text-xs font-medium text-muted-foreground">
                {headers[0] ?? "Parameter"}
              </TableHead>
              <TableHead className="h-8 w-44 text-xs font-medium text-muted-foreground">
                {headers[1] ?? "Result"}
              </TableHead>
              {hasUnitColumn && (
                <TableHead className="h-8 w-24 text-xs font-medium text-muted-foreground">
                  {headers[2] ?? "Unit"}
                </TableHead>
              )}
              <TableHead className="h-8 text-xs font-medium text-muted-foreground">
                {hasUnitColumn
                  ? (headers[3] ?? "Reference")
                  : (headers[2] ?? "Reference")}
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row, index) => {
              const flag = isResultAbnormal(
                row.result,
                row.reference,
                patientGender
              );
              const needsReview = reviewRowIds.has(row.id);
              const isFlashing = flashRowIds?.has(row.id) ?? false;

              return (
                <TableRow
                  key={row.id}
                  className={cn(
                    "border-b border-border/50 transition-colors hover:bg-muted/25",
                    needsReview
                      ? "border-l-2 border-l-warning"
                      : flag
                        ? "border-l-2 border-l-destructive"
                        : "border-l-2 border-l-transparent",
                    isFlashing && "opd-feedback-wash"
                  )}
                >
                  <TableCell className="py-2 pl-2 font-medium text-foreground">
                    {row.parameter}
                  </TableCell>
                  <TableCell className="py-1.5">
                    <div className="flex items-center gap-1.5">
                      <Input
                        ref={(el) => {
                          inputRefs.current[index] = el;
                        }}
                        type="text"
                        spellCheck={false}
                        value={row.result}
                        disabled={disabled}
                        placeholder="—"
                        aria-label={`${row.parameter} result`}
                        onChange={(e) => {
                          onChangeRow(row.id, e.target.value);
                          if (needsReview) onConfirmReviewRow(row.id);
                        }}
                        onKeyDown={(e) => handleNavKey(e, index)}
                        className={cn(
                          "border-transparent bg-muted/45 shadow-none tabular-nums focus-visible:border-primary focus-visible:bg-card focus-visible:shadow-glass-xs",
                          flag &&
                            "font-semibold text-destructive-text focus-visible:border-destructive",
                          needsReview && "border-warning-border bg-warning-bg/30"
                        )}
                      />

                      {flag && (
                        <motion.span
                          key={`${row.id}-${flag}`}
                          initial={{ scale: 0.75, opacity: 0 }}
                          animate={{ scale: 1, opacity: 1 }}
                          transition={SPRING_POP}
                          className="inline-flex shrink-0"
                        >
                          <Badge
                            variant="destructive"
                            className="px-1.5 py-0 text-xs font-bold"
                          >
                            {flag === "high" ? "H" : "L"}
                          </Badge>
                        </motion.span>
                      )}

                      {needsReview && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          title="Confirm value"
                          aria-label={`Confirm value for ${row.parameter}`}
                          disabled={disabled}
                          onClick={() => onConfirmReviewRow(row.id)}
                          className="shrink-0 text-warning hover:bg-warning-hover hover:text-warning"
                        >
                          <Check className="size-3.5" />
                        </Button>
                      )}
                    </div>
                  </TableCell>
                  {hasUnitColumn && (
                    <TableCell className="whitespace-nowrap py-2 text-xs text-secondary-foreground">
                      {row.unit}
                    </TableCell>
                  )}
                  <TableCell className="py-2 text-xs text-muted-foreground tabular-nums">
                    {row.reference}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      {/* Mobile stacked rows (< 640px, zero horizontal scrolling) */}
      <div className="divide-y divide-border/60 border-t border-border/70 sm:hidden">
        {rows.map((row) => {
          const flag = isResultAbnormal(row.result, row.reference, patientGender);
          const needsReview = reviewRowIds.has(row.id);
          const isFlashing = flashRowIds?.has(row.id) ?? false;

          return (
            <div
              key={row.id}
              className={cn(
                "space-y-1.5 py-3 pl-2.5",
                needsReview
                  ? "border-l-2 border-l-warning"
                  : flag
                    ? "border-l-2 border-l-destructive"
                    : "border-l-2 border-l-transparent",
                isFlashing && "opd-feedback-wash"
              )}
            >
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-sm font-medium text-foreground">
                  {row.parameter}
                </span>
                <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                  {row.reference}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Input
                  type="text"
                  spellCheck={false}
                  value={row.result}
                  disabled={disabled}
                  placeholder="—"
                  aria-label={`${row.parameter} result`}
                  onChange={(e) => {
                    onChangeRow(row.id, e.target.value);
                    if (needsReview) onConfirmReviewRow(row.id);
                  }}
                  className={cn(
                    "flex-1 border-transparent bg-muted/45 shadow-none tabular-nums focus-visible:border-primary focus-visible:bg-card",
                    flag && "font-semibold text-destructive-text",
                    needsReview && "border-warning-border bg-warning-bg/30"
                  )}
                />
                {hasUnitColumn && row.unit && (
                  <span className="shrink-0 text-xs text-secondary-foreground">
                    {row.unit}
                  </span>
                )}
                {flag && (
                  <Badge variant="destructive" className="px-1.5 py-0 text-xs font-bold">
                    {flag === "high" ? "H" : "L"}
                  </Badge>
                )}
                {needsReview && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    disabled={disabled}
                    aria-label={`Confirm value for ${row.parameter}`}
                    onClick={() => onConfirmReviewRow(row.id)}
                    className="shrink-0 text-warning"
                  >
                    <Check className="size-3.5" />
                  </Button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
