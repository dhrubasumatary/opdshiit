import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useQuery } from "convex/react";
import { Printer } from "lucide-react";
import { api } from "../../convex/_generated/api";
import type { Doc } from "../../convex/_generated/dataModel";
import { DEPARTMENT_LABELS, formatGenderShort } from "../../convex/lib/constants";
import { applyAbnormalHighlightsToHtml } from "../lib/abnormalHighlight";
import { formatIstDateTime } from "../lib/format";
import { sanitizeReportHtml } from "../lib/sanitizeHtml";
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

type PacketItem = {
  order: Doc<"orders">;
  version: Doc<"reportVersions">;
  originalSignedAt?: number;
};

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
  const facility = useQuery(api.facility.get, open ? {} : "skip");
  const packetRows = useQuery(
    api.reports.getLabPacket,
    open ? { labNo: order.labNo } : "skip"
  );

  const [letterheadMode, setLetterheadMode] = useState<"digital" | "preprinted">(
    "digital"
  );
  const [topMarginMm, setTopMarginMm] = useState(38);
  const [packetScope, setPacketScope] = useState<"single" | "lab">("single");
  const [defaultsApplied, setDefaultsApplied] = useState(false);

  useEffect(() => {
    if (open && facility && !defaultsApplied) {
      setLetterheadMode(facility.defaultLetterheadMode);
      setTopMarginMm(facility.preprintedTopMarginMm);
      setDefaultsApplied(true);
    }
    if (!open && defaultsApplied) {
      setDefaultsApplied(false);
      setPacketScope("single");
    }
  }, [open, facility, defaultsApplied]);

  const activeItems: PacketItem[] =
    packetScope === "lab" && packetRows && packetRows.length > 0
      ? packetRows
          .filter((row) => row.latestVersion !== null)
          .map((row) => ({
            order: row.order,
            version: row.latestVersion!,
            originalSignedAt: row.originalSignedAt,
          }))
      : [{ order, version, originalSignedAt }];

  const hasMultipleInLab = (packetRows?.length ?? 0) > 1;
  const hasDraft = activeItems.some((item) => item.version.status === "draft");
  const hasRadiology = activeItems.some(
    (item) => item.order.department === "radiology"
  );
  const primaryOrder = activeItems[0].order;

  const letterheadBlock =
    facility && letterheadMode === "digital" ? (
      <div className="mb-3 flex items-start justify-between gap-4 border-b-2 border-foreground pb-2.5">
        <div className="flex items-start gap-3">
          {facility.logoUrl && (
            <img
              src={facility.logoUrl}
              alt=""
              className="max-h-14 max-w-16 shrink-0 object-contain"
            />
          )}
          <div>
            <div className="text-base font-bold tracking-tight text-foreground">
              {facility.hospitalName}
            </div>
            {facility.tagline && (
              <div className="text-xs text-secondary-foreground">
                {facility.tagline}
              </div>
            )}
            <div className="mt-0.5 text-xs text-secondary-foreground">
              {[...facility.addressLines, facility.cityStatePin]
                .filter(Boolean)
                .join(", ")}
            </div>
            <div className="text-xs text-secondary-foreground tabular-nums">
              {[
                `Ph: ${facility.phone}`,
                facility.email,
                facility.website,
              ]
                .filter(Boolean)
                .join(" · ")}
            </div>
          </div>
        </div>

        <div className="shrink-0 text-right text-xs text-secondary-foreground">
          {facility.registrationNo && (
            <div className="font-medium text-foreground">
              Reg: {facility.registrationNo}
            </div>
          )}
          {facility.accreditationLine && (
            <div className="mt-0.5 font-medium">
              {facility.accreditationLine}
            </div>
          )}
        </div>
      </div>
    ) : null;

  const sheetBody = (
    <div className={hasDraft ? "opd-doc-draft-mark" : undefined}>
      {hasDraft && (
        <div aria-hidden="true" className="opd-doc-draft-watermark">
          DRAFT
        </div>
      )}

      {/* Semantic repeating frame so pre-printed margin & patient strip repeat on EVERY page */}
      <table className="opd-doc-packet-frame relative z-10">
        <thead>
          {letterheadMode === "preprinted" && (
            <tr>
              <th
                aria-hidden="true"
                className="border-none bg-transparent p-0 font-normal"
                style={{ height: `${topMarginMm}mm` }}
              />
            </tr>
          )}
          <tr>
            <th className="border-none bg-transparent p-0 pb-2 text-left font-normal">
              {letterheadBlock}

              <div className="opd-doc-meta-grid">
                <div className="space-y-0.5">
                  <MetaRow
                    label="Patient"
                    value={primaryOrder.patientSnapshot.fullName}
                    bold
                  />
                  <MetaRow
                    label="Age / Sex"
                    value={`${primaryOrder.patientSnapshot.ageLabel} / ${formatGenderShort(primaryOrder.patientSnapshot.gender)}`}
                  />
                  <MetaRow
                    label="Mobile"
                    value={primaryOrder.patientSnapshot.mobile}
                  />
                  <MetaRow
                    label="Ref. By"
                    value={primaryOrder.patientSnapshot.referredBy}
                  />
                  <MetaRow
                    label={activeItems.length > 1 ? "Tests" : "Investigation"}
                    value={
                      activeItems.length > 1
                        ? `${activeItems.length} tests (${activeItems.map((i) => i.order.serviceCode).join(", ")})`
                        : primaryOrder.serviceName
                    }
                    bold
                  />
                </div>

                <div className="space-y-0.5">
                  <MetaRow
                    label="UHID"
                    value={primaryOrder.patientSnapshot.uhid}
                  />
                  <MetaRow
                    label="Lab No"
                    value={
                      primaryOrder.caseNo
                        ? `${primaryOrder.labNo} (${primaryOrder.caseNo})`
                        : primaryOrder.labNo
                    }
                    bold
                  />
                  <MetaRow label="Bill No" value={primaryOrder.billNo} />
                  <MetaRow
                    label="Sample"
                    value={primaryOrder.sampleType ?? "—"}
                  />
                  <MetaRow
                    label="Registered"
                    value={formatIstDateTime(primaryOrder.createdAt)}
                  />
                </div>
              </div>
            </th>
          </tr>
        </thead>

        <tbody>
          <tr>
            <td className="border-none bg-transparent p-0 pt-2">
              {activeItems.map((item, idx) => {
                const safeHtml = applyAbnormalHighlightsToHtml(
                  sanitizeReportHtml(item.version.contentHtml),
                  item.order.patientSnapshot.gender
                );
                const hasAbnormal = safeHtml.includes("data-abnormal=");
                const showPageBreak = idx > 0 && activeItems.length > 1 && item.order.department !== activeItems[idx - 1].order.department;

                return (
                  <article
                    key={item.order._id}
                    className={
                      showPageBreak
                        ? "opd-doc-page-break pt-2"
                        : idx > 0
                          ? "mt-6 border-t border-border pt-4"
                          : undefined
                    }
                  >
                    <div className="mb-2 flex items-baseline justify-between border-b border-foreground pb-1">
                      <div>
                        <span className="text-xs font-bold tracking-wider uppercase text-foreground">
                          {DEPARTMENT_LABELS[item.order.department]}
                        </span>
                        <span className="ml-2 text-sm font-semibold text-foreground">
                          — {item.order.serviceName}
                        </span>
                      </div>
                      <span className="text-xs text-secondary-foreground tabular-nums">
                        {item.order.sampleCollectedAt
                          ? `Collected: ${formatIstDateTime(item.order.sampleCollectedAt)} · `
                          : ""}
                        {item.version.status === "signed_off" &&
                        item.version.signedOffAt
                          ? `Reported: ${formatIstDateTime(item.version.signedOffAt)}`
                          : `Draft Saved: ${formatIstDateTime(item.version.enteredAt)}`}
                      </span>
                    </div>

                    {item.version.status === "draft" && (
                      <div className="mb-2 border border-foreground px-2.5 py-1 text-xs font-bold uppercase tracking-wide">
                        Draft — Not Signed Off
                      </div>
                    )}

                    {item.version.isAmendment && (
                      <div className="opd-print-avoid-break mb-2 border border-foreground px-2.5 py-1.5 text-xs">
                        <div className="font-bold uppercase tracking-wide">
                          Amended Report (v{item.version.versionNumber})
                        </div>
                        {item.version.amendmentReason && (
                          <div>Reason: {item.version.amendmentReason}</div>
                        )}
                        <div className="tabular-nums">
                          {item.originalSignedAt
                            ? `Original: ${formatIstDateTime(item.originalSignedAt)} · `
                            : ""}
                          {item.version.signedOffAt
                            ? `Amended: ${formatIstDateTime(item.version.signedOffAt)}`
                            : ""}
                        </div>
                      </div>
                    )}

                    <div
                      className="opd-doc-report-body"
                      dangerouslySetInnerHTML={{ __html: safeHtml }}
                    />

                    {hasAbnormal && (
                      <p className="mt-1 text-xs text-secondary-foreground">
                        <strong>H</strong> = High · <strong>L</strong> = Low
                        (outside biological reference interval)
                      </p>
                    )}

                    {activeItems.length > 1 && (
                      <div className="opd-print-avoid-break mt-4 flex items-end justify-between text-xs">
                        <div className="text-secondary-foreground">
                          <div>Entered by: {item.version.enteredByName}</div>
                        </div>
                        <div className="text-right">
                          {item.version.status === "signed_off" ? (
                            <>
                              <div className="opd-doc-sig-space" />
                              <div className="font-semibold text-foreground">
                                {item.version.signedOffByName}
                              </div>
                              {item.version.signedOffQualification && (
                                <div className="text-secondary-foreground">
                                  {item.version.signedOffQualification}
                                </div>
                              )}
                              {item.version.signedOffRegistrationNo && (
                                <div className="text-secondary-foreground">
                                  Reg No: {item.version.signedOffRegistrationNo}
                                </div>
                              )}
                            </>
                          ) : (
                            <div className="text-secondary-foreground">
                              Awaiting doctor sign-off
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}

              <div className="opd-print-avoid-break mt-6">
                <div className="mb-3 text-center text-xs font-medium tracking-widest uppercase text-secondary-foreground">
                  *** End of Report ***
                </div>

                {activeItems.length === 1 && (
                  <div className="flex items-end justify-between border-t border-border pt-2 text-xs">
                    <div className="space-y-0.5 text-secondary-foreground">
                      <div className="opd-doc-sig-space" />
                      <div>
                        Entered / Checked by:{" "}
                        <span className="font-medium text-foreground">
                          {activeItems[0].version.enteredByName}
                        </span>
                      </div>
                      {activeItems[0].order.sampleCollectedByName && (
                        <div>
                          Sample by: {activeItems[0].order.sampleCollectedByName}
                        </div>
                      )}
                    </div>

                    <div className="min-w-48 text-right">
                      {activeItems[0].version.status === "signed_off" ? (
                        <>
                          <div className="opd-doc-sig-space" />
                          <div className="text-sm font-bold text-foreground">
                            {activeItems[0].version.signedOffByName}
                          </div>
                          {activeItems[0].version.signedOffQualification && (
                            <div className="text-secondary-foreground">
                              {activeItems[0].version.signedOffQualification}
                            </div>
                          )}
                          {activeItems[0].version.signedOffRegistrationNo && (
                            <div className="text-secondary-foreground">
                              Reg No:{" "}
                              {activeItems[0].version.signedOffRegistrationNo}
                            </div>
                          )}
                          {activeItems[0].version.signedOffAt && (
                            <div className="text-muted-foreground tabular-nums">
                              Signed:{" "}
                              {formatIstDateTime(
                                activeItems[0].version.signedOffAt
                              )}
                            </div>
                          )}
                        </>
                      ) : (
                        <div className="py-4 text-secondary-foreground">
                          Awaiting doctor sign-off
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {hasRadiology && facility?.pcpndtDeclaration && (
                  <div className="mt-3 border border-border px-2.5 py-1.5 text-xs text-secondary-foreground">
                    {facility.pcpndtDeclaration}
                  </div>
                )}

                {facility?.reportFooterNote && (
                  <div className="mt-3 border-t border-border pt-2 text-xs text-muted-foreground">
                    {facility.reportFooterNote}
                  </div>
                )}
              </div>
            </td>
          </tr>
        </tbody>

        <tfoot>
          <tr>
            <td className="border-none bg-transparent p-0 pt-2" />
          </tr>
        </tfoot>
      </table>
    </div>
  );

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-5xl bg-stage">
          <DialogHeader className="opd-no-print flex-row flex-wrap items-center justify-between gap-3 border-b border-paper-border bg-background">
            <div className="flex flex-col gap-0.5">
              <DialogTitle>Report preview (A4)</DialogTitle>
              <DialogDescription>
                {order.labNo} · v{version.versionNumber} · Uncheck browser
                headers/footers if URL or date appear when printing
              </DialogDescription>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {hasMultipleInLab && (
                <ToggleGroup
                  type="single"
                  size="sm"
                  aria-label="Report packet scope"
                  value={packetScope}
                  onValueChange={(next) => {
                    if (next) setPacketScope(next as "single" | "lab");
                  }}
                >
                  <ToggleGroupItem value="single">This test</ToggleGroupItem>
                  <ToggleGroupItem value="lab">
                    Full Lab No ({packetRows?.length})
                  </ToggleGroupItem>
                </ToggleGroup>
              )}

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

              <Button
                size="sm"
                disabled={facility === undefined}
                onClick={() => window.print()}
              >
                <Printer className="size-3.5" strokeWidth={1.6} />
                Print A4
              </Button>
            </div>
          </DialogHeader>

          <DialogBody className="bg-stage p-6">
            <div className="opd-doc-report opd-paper-shadow border border-paper-border">
              {sheetBody}
            </div>
          </DialogBody>
        </DialogContent>
      </Dialog>

      {open &&
        createPortal(
          <div className="opd-print-only opd-print-sheet opd-print-report-a4">
            {sheetBody}
          </div>,
          document.body
        )}
    </>
  );
}

function MetaRow({
  label,
  value,
  bold = false,
}: {
  label: string;
  value: string;
  bold?: boolean;
}) {
  return (
    <div className="opd-doc-meta-row">
      <span className="opd-doc-meta-label">{label}</span>
      <span className={bold ? "font-semibold text-foreground" : "text-foreground"}>
        {value}
      </span>
    </div>
  );
}
