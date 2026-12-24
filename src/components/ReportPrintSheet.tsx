import { useState } from "react";
import { createPortal } from "react-dom";
import { Printer } from "lucide-react";
import type { Doc } from "../../convex/_generated/dataModel";
import { DEPARTMENT_LABELS, formatGenderShort } from "../../convex/lib/constants";
import { applyAbnormalHighlightsToHtml } from "../lib/abnormalHighlight";
import { formatIstDateTime } from "../lib/format";
import { sanitizeReportHtml } from "../lib/sanitizeHtml";
import { Alert, AlertDescription } from "./ui/alert";
import { Button } from "./ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "./ui/dialog";
import { Input } from "./ui/input";
import { ToggleGroup, ToggleGroupItem } from "./ui/toggle-group";

export function ReportPrintSheet({
  order,
  version,
  originalSignedAt,
  open,
  onOpenChange,
}: {
  order: Doc<"orders">;
  version: Doc<"reportVersions">;
  originalSignedAt?: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [letterheadMode, setLetterheadMode] = useState<"digital" | "preprinted">(
    "digital"
  );
  const [topMarginMm, setTopMarginMm] = useState(35);

  const safeHtml = applyAbnormalHighlightsToHtml(
    sanitizeReportHtml(version.contentHtml),
    order.patientSnapshot.gender
  );
  const preprintedStyle =
    letterheadMode === "preprinted"
      ? { paddingTop: `${topMarginMm}mm` }
      : undefined;

  const sheetBody = (
    <>
      {letterheadMode === "digital" && (
        <div className="mb-4 flex items-baseline justify-between border-b border-foreground pb-3">
          <div>
            <h2 className="text-xl font-semibold tracking-tight text-foreground">
              OPD Desk
            </h2>
            <p className="text-xs text-secondary-foreground">
              Diagnostic &amp; Outpatient Report
            </p>
          </div>
          <span className="text-xs font-medium text-muted-foreground">
            {DEPARTMENT_LABELS[order.department]}
          </span>
        </div>
      )}

      {version.status === "draft" && (
        <Alert variant="warning" className="mb-4 py-2">
          <AlertDescription className="text-xs font-medium">
            DRAFT — NOT SIGNED OFF
          </AlertDescription>
        </Alert>
      )}

      {version.isAmendment && (
        <Alert variant="warning" className="opd-print-avoid-break mb-4 py-2">
          <AlertDescription className="space-y-0.5 text-xs">
            <div className="font-semibold">
              AMENDED REPORT (v{version.versionNumber})
            </div>
            {version.amendmentReason && (
              <div>Reason: {version.amendmentReason}</div>
            )}
            <div className="tabular-nums">
              {originalSignedAt
                ? `Original: ${formatIstDateTime(originalSignedAt)} · `
                : ""}
              {version.signedOffAt
                ? `Amended: ${formatIstDateTime(version.signedOffAt)}`
                : ""}
            </div>
          </AlertDescription>
        </Alert>
      )}

      <div className="opd-print-avoid-break mb-5 grid grid-cols-2 gap-x-8 gap-y-1.5 border-y border-border py-3 text-xs tabular-nums">
        <div>
          <span className="text-muted-foreground">Patient: </span>
          <span className="font-semibold text-foreground">
            {order.patientSnapshot.fullName}
          </span>
        </div>
        <div className="text-right">
          <span className="text-muted-foreground">Lab No: </span>
          <span className="opd-mono font-medium text-foreground">
            {order.labNo}
          </span>
        </div>
        <div>
          <span className="text-muted-foreground">Age / Sex: </span>
          <span className="text-foreground">
            {order.patientSnapshot.ageLabel} /{" "}
            {formatGenderShort(order.patientSnapshot.gender)}
          </span>
        </div>
        <div className="text-right">
          <span className="text-muted-foreground">UHID: </span>
          <span className="opd-mono text-foreground">
            {order.patientSnapshot.uhid}
          </span>
        </div>
        <div>
          <span className="text-muted-foreground">Ref By: </span>
          <span className="text-foreground">
            {order.patientSnapshot.referredBy}
          </span>
        </div>
        <div className="text-right">
          <span className="text-muted-foreground">Sample Time: </span>
          <span className="text-foreground">
            {order.sampleCollectedAt
              ? formatIstDateTime(order.sampleCollectedAt)
              : "—"}
          </span>
        </div>
        <div>
          <span className="text-muted-foreground">Test: </span>
          <span className="font-medium text-foreground">
            {order.serviceName}
          </span>
        </div>
        <div className="text-right">
          <span className="text-muted-foreground">
            {version.status === "signed_off" ? "Report Time: " : "Draft Saved: "}
          </span>
          <span className="text-foreground">
            {version.signedOffAt
              ? formatIstDateTime(version.signedOffAt)
              : formatIstDateTime(version.enteredAt)}
          </span>
        </div>
      </div>

      <div
        className="opd-report-body"
        dangerouslySetInnerHTML={{ __html: safeHtml }}
      />

      <div className="opd-print-avoid-break mt-10 flex items-end justify-between border-t border-border pt-4 text-xs">
        <span className="text-muted-foreground">End of Report</span>
        <div className="text-right">
          {version.status === "signed_off" ? (
            <>
              <div className="text-sm font-semibold text-foreground">
                {version.signedOffByName}
              </div>
              {version.signedOffQualification && (
                <div className="text-secondary-foreground">
                  {version.signedOffQualification}
                </div>
              )}
              {version.signedOffRegistrationNo && (
                <div className="opd-mono text-muted-foreground">
                  Reg: {version.signedOffRegistrationNo}
                </div>
              )}
            </>
          ) : (
            <div className="text-muted-foreground">Awaiting doctor sign-off</div>
          )}
        </div>
      </div>
    </>
  );

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-4xl bg-stage">
          <DialogHeader className="opd-no-print flex-row flex-wrap items-center justify-between gap-3 border-b border-paper-border bg-background">
            <div className="flex flex-col gap-0.5">
              <DialogTitle>Report preview (A4)</DialogTitle>
              <DialogDescription className="opd-mono">
                {order.labNo} · v{version.versionNumber}
              </DialogDescription>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <ToggleGroup
                type="single"
                size="sm"
                aria-label="Letterhead mode"
                value={letterheadMode}
                onValueChange={(next) => {
                  if (next)
                    setLetterheadMode(next as "digital" | "preprinted");
                }}
              >
                <ToggleGroupItem value="digital">Digital</ToggleGroupItem>
                <ToggleGroupItem value="preprinted">Pre-printed</ToggleGroupItem>
              </ToggleGroup>

              {letterheadMode === "preprinted" && (
                <label className="inline-flex items-center gap-1.5 text-xs text-secondary-foreground">
                  Top (mm)
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    value={topMarginMm}
                    onChange={(e) =>
                      setTopMarginMm(
                        Math.max(
                          0,
                          Math.min(100, parseInt(e.target.value, 10) || 0)
                        )
                      )
                    }
                    className="h-8 w-16 px-2 text-right text-xs tabular-nums"
                  />
                </label>
              )}

              <Button size="sm" onClick={() => window.print()}>
                <Printer className="size-3.5" strokeWidth={1.6} />
                Print A4
              </Button>
            </div>
          </DialogHeader>

          <DialogBody className="bg-stage p-6">
            <div
              className="opd-print-preview opd-paper-shadow mx-auto max-w-2xl border border-paper-border bg-paper p-8 text-foreground"
              style={preprintedStyle}
            >
              {sheetBody}
            </div>
          </DialogBody>
        </DialogContent>
      </Dialog>

      {open &&
        createPortal(
          <div
            className="opd-print-only opd-print-sheet bg-card text-foreground"
            style={preprintedStyle}
          >
            {sheetBody}
          </div>,
          document.body
        )}
    </>
  );
}
