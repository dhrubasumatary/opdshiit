import { useState } from "react";
import { createPortal } from "react-dom";
import { Printer } from "lucide-react";
import type { Doc } from "../../convex/_generated/dataModel";
import { DEPARTMENT_LABELS, formatGenderShort } from "../../convex/lib/constants";
import { applyAbnormalHighlightsToHtml } from "../lib/abnormalHighlight";
import { formatIstDateTime } from "../lib/format";
import { sanitizeReportHtml } from "../lib/sanitizeHtml";
import { Button } from "./ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "./ui/dialog";
import { Input } from "./ui/input";
import { SegmentedControl } from "./ui/segmented-control";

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
        <div className="mb-4 flex items-baseline justify-between border-b border-[#1C1917] pb-3">
          <div>
            <h2 className="text-[20px] leading-6 font-semibold tracking-tight text-[#1C1917]">
              OPD Desk
            </h2>
            <p className="text-[12px] text-[#57534E]">
              Diagnostic &amp; Outpatient Report
            </p>
          </div>
          <span className="text-[12px] font-medium text-[#6B655E]">
            {DEPARTMENT_LABELS[order.department]}
          </span>
        </div>
      )}

      {version.status === "draft" && (
        <div className="mb-4 rounded-[5px] border border-[#EAD6B4] bg-[#FAF3E6] px-3 py-1.5 text-[12px] font-medium text-[#7C4A03]">
          DRAFT — NOT SIGNED OFF
        </div>
      )}

      {version.isAmendment && (
        <div className="opd-print-avoid-break mb-4 space-y-0.5 rounded-[5px] border border-[#EAD6B4] bg-[#FAF3E6] px-3 py-2 text-[12px] text-[#7C4A03]">
          <div className="font-semibold">
            AMENDED REPORT (v{version.versionNumber})
          </div>
          {version.amendmentReason && (
            <div>Reason: {version.amendmentReason}</div>
          )}
          <div className="tabular-nums text-[11px]">
            {originalSignedAt
              ? `Original: ${formatIstDateTime(originalSignedAt)} · `
              : ""}
            {version.signedOffAt
              ? `Amended: ${formatIstDateTime(version.signedOffAt)}`
              : ""}
          </div>
        </div>
      )}

      <div className="opd-print-avoid-break mb-5 grid grid-cols-2 gap-x-8 gap-y-1.5 border-y border-[#E8E5DF] py-3 text-[13px] tabular-nums">
        <div>
          <span className="text-[#6B655E]">Patient: </span>
          <span className="font-semibold text-[#1C1917]">
            {order.patientSnapshot.fullName}
          </span>
        </div>
        <div className="text-right">
          <span className="text-[#6B655E]">Lab No: </span>
          <span className="opd-mono text-[12px] font-medium text-[#1C1917]">
            {order.labNo}
          </span>
        </div>
        <div>
          <span className="text-[#6B655E]">Age / Sex: </span>
          <span className="text-[#1C1917]">
            {order.patientSnapshot.ageLabel} /{" "}
            {formatGenderShort(order.patientSnapshot.gender)}
          </span>
        </div>
        <div className="text-right">
          <span className="text-[#6B655E]">UHID: </span>
          <span className="opd-mono text-[12px] text-[#1C1917]">
            {order.patientSnapshot.uhid}
          </span>
        </div>
        <div>
          <span className="text-[#6B655E]">Ref By: </span>
          <span className="text-[#1C1917]">{order.patientSnapshot.referredBy}</span>
        </div>
        <div className="text-right">
          <span className="text-[#6B655E]">Sample Time: </span>
          <span className="text-[#1C1917]">
            {order.sampleCollectedAt
              ? formatIstDateTime(order.sampleCollectedAt)
              : "—"}
          </span>
        </div>
        <div>
          <span className="text-[#6B655E]">Test: </span>
          <span className="font-medium text-[#1C1917]">{order.serviceName}</span>
        </div>
        <div className="text-right">
          <span className="text-[#6B655E]">Report Time: </span>
          <span className="text-[#1C1917]">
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

      <div className="opd-print-avoid-break mt-10 flex items-end justify-between border-t border-[#E8E5DF] pt-4 text-[13px]">
        <span className="text-[#6B655E]">End of Report</span>
        <div className="text-right">
          {version.status === "signed_off" ? (
            <>
              <div className="font-semibold text-[#1C1917]">
                {version.signedOffByName}
              </div>
              {version.signedOffQualification && (
                <div className="text-[12px] text-[#57534E]">
                  {version.signedOffQualification}
                </div>
              )}
              {version.signedOffRegistrationNo && (
                <div className="opd-mono text-[11px] text-[#6B655E]">
                  Reg: {version.signedOffRegistrationNo}
                </div>
              )}
            </>
          ) : (
            <div className="text-[#6B655E]">Awaiting doctor sign-off</div>
          )}
        </div>
      </div>
    </>
  );

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-[820px] gap-0 overflow-hidden bg-[#ECEAE3] p-0">
          <div className="opd-no-print flex flex-wrap items-center justify-between gap-3 border-b border-[#DDDAD0] bg-[#F8F7F4] px-5 py-3 pr-12">
            <DialogHeader className="p-0 pr-0">
              <DialogTitle className="text-[15px]">Report preview (A4)</DialogTitle>
              <DialogDescription className="opd-mono text-[12px]">
                {order.labNo} · v{version.versionNumber}
              </DialogDescription>
            </DialogHeader>

            <div className="flex flex-wrap items-center gap-2.5">
              <SegmentedControl
                ariaLabel="Letterhead mode"
                size="sm"
                value={letterheadMode}
                onChange={setLetterheadMode}
                options={[
                  { value: "digital", label: "Digital" },
                  { value: "preprinted", label: "Pre-printed" },
                ]}
              />

              {letterheadMode === "preprinted" && (
                <label className="inline-flex items-center gap-1.5 text-[12px] text-[#57534E]">
                  Top (mm)
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    value={topMarginMm}
                    onChange={(e) =>
                      setTopMarginMm(
                        Math.max(0, Math.min(100, parseInt(e.target.value, 10) || 0))
                      )
                    }
                    className="h-7 w-16 px-2 text-right tabular-nums text-[12px]"
                  />
                </label>
              )}

              <Button size="sm" onClick={() => window.print()}>
                <Printer className="size-3.5" strokeWidth={1.6} />
                Print A4
              </Button>
            </div>
          </div>

          <div className="max-h-[76vh] overflow-y-auto bg-[#ECEAE3] p-6 sm:p-8">
            <div
              className="opd-print-preview opd-paper-shadow mx-auto max-w-[700px] border border-[#DDDAD0] bg-[#FAF8F4] p-8 text-[#1C1917]"
              style={preprintedStyle}
            >
              {sheetBody}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {open &&
        createPortal(
          <div
            className="opd-print-only opd-print-sheet bg-white text-[#1C1917]"
            style={preprintedStyle}
          >
            {sheetBody}
          </div>,
          document.body
        )}
    </>
  );
}
