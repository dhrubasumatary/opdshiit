import { useState } from "react";
import { createPortal } from "react-dom";
import type { Doc } from "../../convex/_generated/dataModel";
import { DEPARTMENT_LABELS, formatGenderShort } from "../../convex/lib/constants";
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

  const safeHtml = sanitizeReportHtml(version.contentHtml);
  const preprintedStyle =
    letterheadMode === "preprinted"
      ? { paddingTop: `${topMarginMm}mm` }
      : undefined;

  const sheetBody = (
    <>
      {letterheadMode === "digital" && (
        <div className="mb-4 flex items-baseline justify-between border-b border-[#111C21] pb-3">
          <div>
            <h2 className="text-[20px] leading-6 font-semibold">OPD Desk</h2>
            <p className="text-[12px] text-[#43535B]">
              Diagnostic &amp; Outpatient Report (Prototype — Fake Data Only)
            </p>
          </div>
          <span className="text-[12px] text-[#64747C]">
            {DEPARTMENT_LABELS[order.department]}
          </span>
        </div>
      )}

      {version.status === "draft" && (
        <div className="mb-4 rounded-[4px] border border-[#F2CFA0] bg-[#FEF6EA] px-3 py-1.5 text-[13px] font-medium text-[#9A3D08]">
          DRAFT — NOT SIGNED OFF
        </div>
      )}

      {version.isAmendment && (
        <div className="opd-print-avoid-break mb-4 rounded-[4px] border border-[#F2CFA0] bg-[#FEF6EA] px-3 py-2 text-[13px] text-[#9A3D08] space-y-0.5">
          <div className="font-semibold">
            AMENDED REPORT (v{version.versionNumber})
          </div>
          {version.amendmentReason && (
            <div>Reason: {version.amendmentReason}</div>
          )}
          <div className="tabular-nums text-[12px]">
            {originalSignedAt
              ? `Original: ${formatIstDateTime(originalSignedAt)} · `
              : ""}
            {version.signedOffAt
              ? `Amended: ${formatIstDateTime(version.signedOffAt)}`
              : ""}
          </div>
        </div>
      )}

      <div className="opd-print-avoid-break mb-5 grid grid-cols-2 gap-x-8 gap-y-1.5 border-y border-[#DCE2E6] py-3 text-[13px] tabular-nums">
        <div>
          <span className="text-[#64747C]">Patient: </span>
          <span className="font-semibold">{order.patientSnapshot.fullName}</span>
        </div>
        <div className="text-right">
          <span className="text-[#64747C]">Lab No: </span>
          <span className="font-semibold">{order.labNo}</span>
        </div>
        <div>
          <span className="text-[#64747C]">Age / Sex: </span>
          <span>
            {order.patientSnapshot.ageLabel} /{" "}
            {formatGenderShort(order.patientSnapshot.gender)}
          </span>
        </div>
        <div className="text-right">
          <span className="text-[#64747C]">UHID: </span>
          <span>{order.patientSnapshot.uhid}</span>
        </div>
        <div>
          <span className="text-[#64747C]">Ref By: </span>
          <span>{order.patientSnapshot.referredBy}</span>
        </div>
        <div className="text-right">
          <span className="text-[#64747C]">Sample Time: </span>
          <span>
            {order.sampleCollectedAt
              ? formatIstDateTime(order.sampleCollectedAt)
              : "—"}
          </span>
        </div>
        <div>
          <span className="text-[#64747C]">Test: </span>
          <span className="font-medium">{order.serviceName}</span>
        </div>
        <div className="text-right">
          <span className="text-[#64747C]">Report Time: </span>
          <span>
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

      <div className="opd-print-avoid-break mt-10 flex items-end justify-between border-t border-[#DCE2E6] pt-4 text-[13px]">
        <span className="text-[#64747C]">End of Report</span>
        <div className="text-right">
          {version.status === "signed_off" ? (
            <>
              <div className="font-semibold text-[#111C21]">
                {version.signedOffByName}
              </div>
              {version.signedOffQualification && (
                <div className="text-[12px] text-[#43535B]">
                  {version.signedOffQualification}
                </div>
              )}
              {version.signedOffRegistrationNo && (
                <div className="text-[12px] tabular-nums text-[#64747C]">
                  Reg: {version.signedOffRegistrationNo}
                </div>
              )}
            </>
          ) : (
            <div className="text-[#64747C]">Awaiting doctor sign-off</div>
          )}
        </div>
      </div>
    </>
  );

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-[780px] p-0 gap-0 overflow-hidden">
          <div className="opd-no-print flex flex-wrap items-center justify-between gap-3 border-b border-[#DCE2E6] bg-[#F7F9FA] px-5 py-3 pr-12">
            <DialogHeader className="p-0 pr-0">
              <DialogTitle className="text-[15px]">Report preview (A4)</DialogTitle>
              <DialogDescription className="text-[13px] tabular-nums">
                {order.labNo} · v{version.versionNumber}
              </DialogDescription>
            </DialogHeader>

            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-1.5 text-[13px] text-[#111C21] cursor-pointer">
                <input
                  type="radio"
                  name="letterhead"
                  checked={letterheadMode === "digital"}
                  onChange={() => setLetterheadMode("digital")}
                  className="accent-[#0B5D6B]"
                />
                Digital letterhead
              </label>
              <label className="inline-flex items-center gap-1.5 text-[13px] text-[#111C21] cursor-pointer">
                <input
                  type="radio"
                  name="letterhead"
                  checked={letterheadMode === "preprinted"}
                  onChange={() => setLetterheadMode("preprinted")}
                  className="accent-[#0B5D6B]"
                />
                Pre-printed
              </label>

              {letterheadMode === "preprinted" && (
                <label className="inline-flex items-center gap-1.5 text-[12px] text-[#43535B]">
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
                Print A4
              </Button>
            </div>
          </div>

          <div
            className="opd-print-preview max-h-[75vh] overflow-y-auto bg-white p-8 text-[#111C21]"
            style={preprintedStyle}
          >
            {sheetBody}
          </div>
        </DialogContent>
      </Dialog>

      {open &&
        createPortal(
          <div
            className="opd-print-only opd-print-sheet bg-white text-[#111C21]"
            style={preprintedStyle}
          >
            {sheetBody}
          </div>,
          document.body
        )}
    </>
  );
}
