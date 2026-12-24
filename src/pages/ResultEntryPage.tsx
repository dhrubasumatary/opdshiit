import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, usePaginatedQuery, useQuery } from "convex/react";
import { Link, useSearchParams } from "react-router";
import { api } from "../../convex/_generated/api";
import type { Doc, Id } from "../../convex/_generated/dataModel";
import {
  DEPARTMENT_LABELS,
  formatGenderShort,
  ORDER_STATUS_LABELS,
} from "../../convex/lib/constants";
import { extractErrorMessage } from "../App";
import { useIsOffline } from "../components/OfflineBanner";
import { PatientStrip } from "../components/PatientStrip";
import { ReportPrintSheet } from "../components/ReportPrintSheet";
import { SimpleRichEditor } from "../components/SimpleRichEditor";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../components/ui/select";
import { formatIstDateTime } from "../lib/format";
import { sanitizeReportHtml } from "../lib/sanitizeHtml";
import { useIstToday } from "../lib/useIstToday";
import { cn } from "../lib/utils";

export function ResultEntryPage() {
  const [searchParams] = useSearchParams();
  const orderIdParam = searchParams.get("orderId") as Id<"orders"> | null;

  if (!orderIdParam) {
    return <ResultEntryQueue />;
  }

  return <ResultEntryWorkspace orderId={orderIdParam} />;
}

function ResultEntryQueue() {
  const todayIst = useIstToday();
  const { results: drafts, status: draftsStatus } = usePaginatedQuery(
    api.orders.listWorklist,
    { businessDate: todayIst, status: "draft_entered" },
    { initialNumItems: 25 }
  );
  const { results: collected, status: collectedStatus } = usePaginatedQuery(
    api.orders.listWorklist,
    { businessDate: todayIst, status: "sample_collected" },
    { initialNumItems: 25 }
  );

  const loading =
    draftsStatus === "LoadingFirstPage" || collectedStatus === "LoadingFirstPage";
  const queue = [...drafts, ...collected];

  return (
    <div className="mx-auto max-w-[760px] space-y-4 px-5 py-8">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-[20px] leading-[28px] font-semibold text-[#111C21]">
          Result entry queue
        </h1>
        <Button variant="outline" size="sm" asChild>
          <Link to="/worklist">Open Worklist</Link>
        </Button>
      </div>

      <section className="overflow-hidden rounded-[8px] border border-[#DCE2E6] bg-white">
        {loading ? (
          <div className="space-y-3 p-5" aria-busy="true">
            <div className="opd-skel h-7 w-full" />
            <div className="opd-skel h-7 w-full" />
          </div>
        ) : queue.length === 0 ? (
          <div className="px-5 py-8 text-[14px] text-[#64747C]">
            No collected or draft orders awaiting results for {todayIst}.
          </div>
        ) : (
          <div className="divide-y divide-[#DCE2E6]">
            {queue.map((ord) => (
              <Link
                key={ord._id}
                to={`/result-entry?orderId=${ord._id}`}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-[14px] transition-colors duration-[120ms] hover:bg-[#EEF2F5]"
              >
                <div>
                  <div className="font-medium text-[#111C21]">
                    {ord.serviceName}
                  </div>
                  <div className="tabular-nums text-[12px] text-[#64747C] whitespace-nowrap">
                    {ord.labNo} · {ord.patientSnapshot.fullName} ·{" "}
                    {ord.patientSnapshot.uhid}
                  </div>
                </div>
                <Badge variant="secondary">{ORDER_STATUS_LABELS[ord.status]}</Badge>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function ResultEntryWorkspace({ orderId }: { orderId: Id<"orders"> }) {
  const me = useQuery(api.users.me);
  const isOffline = useIsOffline();
  const reportData = useQuery(api.reports.getByOrder, { orderId });
  const order = reportData?.order ?? null;
  const versions = reportData?.versions ?? [];
  const latestVersion = reportData?.latestVersion ?? null;

  const patient = useQuery(
    api.patients.getById,
    order ? { patientId: order.patientId } : "skip"
  );

  const siblings = useQuery(
    api.orders.listByLabNo,
    order ? { labNo: order.labNo } : "skip"
  );

  const activeTemplates = useQuery(
    api.templates.listActive,
    order ? { department: order.department } : "skip"
  );

  const saveDraft = useMutation(api.reports.saveDraft);
  const signOff = useMutation(api.reports.signOff);
  const amendSignedReport = useMutation(api.reports.amendSignedReport);
  const collectSample = useMutation(api.orders.collectSample);
  const autoLoadedOrderRef = useRef<string | null>(null);

  const [contentHtml, setContentHtml] = useState("");
  const [selectedTemplateCode, setSelectedTemplateCode] = useState<string>("");
  const [amendMode, setAmendMode] = useState(false);
  const [amendmentReason, setAmendmentReason] = useState("");
  const [versionsOpen, setVersionsOpen] = useState(false);
  const [printOpen, setPrintOpen] = useState(false);
  const [printVersion, setPrintVersion] = useState<Doc<"reportVersions"> | null>(
    null
  );
  const [notice, setNotice] = useState<{
    kind: "success" | "error";
    text: string;
    nonce: number;
  } | null>(null);
  const [busy, setBusy] = useState<"collect" | "draft" | "sign" | "amend" | null>(
    null
  );

  // Reset transient UI state only when switching to a different order.
  useEffect(() => {
    setVersionsOpen(false);
    setNotice(null);
  }, [orderId]);

  // Sync editor content whenever the active order or its latest saved version changes.
  useEffect(() => {
    setAmendMode(false);
    setAmendmentReason("");
    if (latestVersion) {
      setContentHtml(latestVersion.contentHtml);
      setSelectedTemplateCode(latestVersion.templateCode ?? "");
    } else {
      setContentHtml("");
      setSelectedTemplateCode("");
    }
  }, [orderId, latestVersion?._id]);

  // Pre-select matching default template by serviceCode when no report exists yet.
  const defaultTemplate = useMemo(() => {
    if (!order || !activeTemplates) return null;
    return (
      activeTemplates.find((tpl) => tpl.serviceCode === order.serviceCode) ??
      activeTemplates[0] ??
      null
    );
  }, [order, activeTemplates]);

  useEffect(() => {
    if (!latestVersion && !selectedTemplateCode && defaultTemplate) {
      setSelectedTemplateCode(defaultTemplate.code);
    }
  }, [latestVersion, selectedTemplateCode, defaultTemplate]);

  // Auto-load the default template once per editable fresh order so staff can type immediately.
  useEffect(() => {
    if (!order || !me || !defaultTemplate || latestVersion) return;
    const isEditableRole = me.role === "lab" || me.role === "doctor";
    const isEditableStatus =
      order.status === "sample_collected" || order.status === "draft_entered";
    if (!isEditableRole || !isEditableStatus) return;
    if (autoLoadedOrderRef.current === order._id) return;
    if (contentHtml.trim() === "") {
      autoLoadedOrderRef.current = order._id;
      setContentHtml(defaultTemplate.contentHtml);
      setSelectedTemplateCode(defaultTemplate.code);
    }
  }, [order, me, defaultTemplate, latestVersion, contentHtml]);

  async function handleCollectSample() {
    if (!order || isOffline) return;
    setNotice(null);
    setBusy("collect");
    try {
      await collectSample({
        orderId: order._id,
        expectedVersion: order.version,
      });
      showNotice(
        "success",
        order.department === "radiology" || order.department === "procedure"
          ? `Started ${order.serviceCode} (${order.labNo}).`
          : `Sample collected for ${order.serviceCode} (${order.labNo}).`
      );
    } catch (err) {
      showNotice("error", extractErrorMessage(err, "Could not collect sample."));
    } finally {
      setBusy(null);
    }
  }

  function showNotice(kind: "success" | "error", text: string) {
    setNotice({ kind, text, nonce: Date.now() });
  }

  function applySelectedTemplate() {
    if (!activeTemplates || !selectedTemplateCode) return;
    const tpl = activeTemplates.find((t) => t.code === selectedTemplateCode);
    if (!tpl) return;
    setContentHtml(tpl.contentHtml);
    showNotice("success", `Loaded template ${tpl.code}.`);
  }

  async function handleSaveDraft() {
    if (!order || isOffline) return;
    setNotice(null);
    setBusy("draft");
    try {
      await saveDraft({
        orderId: order._id,
        expectedVersion: order.version,
        contentHtml,
        templateCode: selectedTemplateCode || undefined,
      });
      showNotice("success", "Draft saved.");
    } catch (err) {
      showNotice("error", extractErrorMessage(err, "Could not save draft."));
    } finally {
      setBusy(null);
    }
  }

  async function handleSignOff() {
    if (!order || isOffline) return;
    setNotice(null);
    setBusy("sign");
    try {
      const res = await signOff({
        orderId: order._id,
        expectedVersion: order.version,
        contentHtml,
        templateCode: selectedTemplateCode || undefined,
      });
      showNotice("success", `Signed off v${res.versionNumber}.`);
    } catch (err) {
      showNotice("error", extractErrorMessage(err, "Could not sign off report."));
    } finally {
      setBusy(null);
    }
  }

  async function handleAmend() {
    if (!order || isOffline) return;
    setNotice(null);
    if (amendmentReason.trim().length < 5) {
      showNotice("error", "Amendment reason must be at least 5 characters.");
      return;
    }
    setBusy("amend");
    try {
      const res = await amendSignedReport({
        orderId: order._id,
        expectedVersion: order.version,
        amendmentReason: amendmentReason.trim(),
        contentHtml,
        templateCode: selectedTemplateCode || undefined,
      });
      setAmendMode(false);
      setAmendmentReason("");
      showNotice("success", `Signed amended report v${res.versionNumber}.`);
    } catch (err) {
      showNotice("error", extractErrorMessage(err, "Could not amend report."));
    } finally {
      setBusy(null);
    }
  }

  const originalSignedAt = useMemo(() => {
    const firstSigned = [...versions]
      .reverse()
      .find((v) => v.status === "signed_off" && !v.isAmendment);
    return firstSigned?.signedOffAt;
  }, [versions]);

  if (reportData === undefined) {
    return (
      <div className="mx-auto max-w-[960px] px-5 py-8 space-y-4" aria-busy="true">
        <div className="opd-skel h-12 w-full" />
        <div className="opd-skel h-72 w-full rounded-[8px]" />
      </div>
    );
  }

  if (order === null) {
    return (
      <div className="mx-auto max-w-[760px] px-5 py-8">
        <div className="rounded-[8px] border border-[#DCE2E6] bg-white p-6 space-y-3">
          <p className="text-[14px] text-[#B42318]">Order was not found.</p>
          <Button variant="outline" size="sm" asChild>
            <Link to="/worklist">Back to Worklist</Link>
          </Button>
        </div>
      </div>
    );
  }

  const isDoctor = me?.role === "doctor";
  const isLab = me?.role === "lab";
  const isAdmin = me?.role === "admin";
  const isEditableDraft =
    (order.status === "sample_collected" || order.status === "draft_entered") &&
    (isLab || isDoctor);
  const canAmend = order.status === "signed_off" && isDoctor;
  const editorEditable = isEditableDraft || (canAmend && amendMode);

  const canCollectCurrentOrder =
    order.status === "pending_sample" &&
    (isLab ||
      isAdmin ||
      (isDoctor &&
        (order.department === "radiology" || order.department === "procedure")));

  return (
    <div className="flex flex-col">
      <PatientStrip
        patient={{
          name: order.patientSnapshot.fullName,
          ageLabel: order.patientSnapshot.ageLabel,
          sex: formatGenderShort(order.patientSnapshot.gender),
          uhid: order.patientSnapshot.uhid,
          duesPaise: patient?.duesPaise ?? 0,
        }}
      />

      <div className="mx-auto w-full max-w-[960px] space-y-5 px-5 py-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-[20px] leading-[28px] font-semibold text-[#111C21]">
                {order.serviceName}
              </h1>
              {order.status === "cancelled" ? (
                <Badge variant="destructive">{ORDER_STATUS_LABELS[order.status]}</Badge>
              ) : (
                <Badge variant="secondary">{ORDER_STATUS_LABELS[order.status]}</Badge>
              )}
            </div>
            <p className="mt-0.5 tabular-nums text-[13px] text-[#64747C]">
              {order.labNo} · {order.serviceCode} ·{" "}
              {DEPARTMENT_LABELS[order.department]}
              {order.sampleType ? ` · ${order.sampleType}` : ""}
              {order.sampleCollectedAt
                ? ` · Sample: ${formatIstDateTime(order.sampleCollectedAt)}`
                : ""}
            </p>
          </div>

          <Button variant="ghost" size="sm" asChild>
            <Link to="/worklist">Back to Worklist</Link>
          </Button>
        </div>

        {/* Sibling tests on the same Lab No */}
        {siblings && siblings.length > 1 && (
          <div className="flex flex-wrap items-center gap-1.5 border-b border-[#DCE2E6] pb-3">
            <span className="mr-1.5 text-[12px] font-medium text-[#64747C]">
              Same Lab No:
            </span>
            {siblings.map((sib) => {
              const active = sib._id === order._id;
              return (
                <Link
                  key={sib._id}
                  to={`/result-entry?orderId=${sib._id}`}
                  className={cn(
                    "rounded-[6px] border px-2.5 py-1 text-[13px] font-medium transition-colors duration-[120ms]",
                    active
                      ? "border-[#0B5D6B] bg-[#E6F2F4] text-[#111C21]"
                      : "border-[#DCE2E6] bg-white text-[#43535B] hover:bg-[#EEF2F5]"
                  )}
                >
                  {sib.serviceCode}
                  <span className="ml-1.5 text-[11px] font-normal text-[#64747C]">
                    ({ORDER_STATUS_LABELS[sib.status]})
                  </span>
                </Link>
              );
            })}
          </div>
        )}

        {notice && (
          <div
            key={notice.nonce}
            role={notice.kind === "error" ? "alert" : "status"}
            className={cn(
              "rounded-[6px] border px-4 py-2 text-[14px]",
              notice.kind === "error"
                ? "border-[#F3C4C0] bg-[#FDF2F2] text-[#B42318]"
                : "opd-feedback-wash border-[#DCE2E6] bg-white text-[#111C21]"
            )}
          >
            {notice.text}
          </div>
        )}

        {order.status === "pending_sample" && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[6px] border border-[#F2CFA0] bg-[#FEF6EA] px-4 py-2.5 text-[14px] text-[#9A3D08]">
            <span>
              {order.department === "radiology" || order.department === "procedure"
                ? "Order has not been started yet."
                : "Sample has not been collected yet. Collect it before entering results."}
            </span>
            {canCollectCurrentOrder && (
              <Button
                variant="outline"
                size="sm"
                disabled={isOffline || busy !== null}
                onClick={() => void handleCollectSample()}
              >
                {busy === "collect"
                  ? "Collecting..."
                  : order.department === "radiology" ||
                      order.department === "procedure"
                    ? "Start order"
                    : "Collect sample"}
              </Button>
            )}
          </div>
        )}

        <section className="space-y-4 rounded-[8px] border border-[#DCE2E6] bg-white p-5">
          {/* Template picker (only while editable) */}
          {editorEditable && (
            <div className="flex flex-wrap items-center gap-2.5">
              <Select
                value={selectedTemplateCode}
                onValueChange={setSelectedTemplateCode}
                disabled={isOffline || busy !== null}
              >
                <SelectTrigger className="w-[300px]" aria-label="Select template">
                  <SelectValue placeholder="Choose report template" />
                </SelectTrigger>
                <SelectContent>
                  {(activeTemplates ?? []).length === 0 ? (
                    <SelectItem value="none" disabled>
                      No templates in department
                    </SelectItem>
                  ) : (
                    (activeTemplates ?? []).map((tpl) => (
                      <SelectItem key={tpl._id} value={tpl.code}>
                        {tpl.name} ({tpl.code})
                      </SelectItem>
                    ))
                  )}
                </SelectContent>
              </Select>
              <Button
                variant="outline"
                size="sm"
                disabled={!selectedTemplateCode || isOffline || busy !== null}
                onClick={applySelectedTemplate}
              >
                Load template
              </Button>
            </div>
          )}

          {/* Signed banner */}
          {order.status === "signed_off" && latestVersion && !amendMode && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[6px] border border-[#DCE2E6] bg-[#F7F9FA] px-3.5 py-2 text-[13px] text-[#43535B]">
              <span>
                Signed by{" "}
                <strong className="text-[#111C21]">
                  {latestVersion.signedOffByName}
                </strong>
                {latestVersion.signedOffQualification
                  ? ` (${latestVersion.signedOffQualification})`
                  : ""}
                {latestVersion.signedOffAt
                  ? ` · ${formatIstDateTime(latestVersion.signedOffAt)}`
                  : ""}
                {latestVersion.isAmendment
                  ? ` · Amended v${latestVersion.versionNumber}`
                  : ` · v${latestVersion.versionNumber}`}
              </span>
            </div>
          )}

          {/* Amendment reason box */}
          {amendMode && (
            <div className="space-y-1.5 rounded-[6px] border border-[#F2CFA0] bg-[#FEF6EA] p-3.5">
              <Label htmlFor="amend-reason" className="text-[#9A3D08]">
                Amendment reason (required — previous signed version stays immutable)
              </Label>
              <Input
                id="amend-reason"
                value={amendmentReason}
                onChange={(e) => setAmendmentReason(e.target.value)}
                placeholder="Explain why this signed report is being amended (min 5 characters)"
                disabled={isOffline || busy !== null}
              />
            </div>
          )}

          {/* Editor or read-only preview */}
          {editorEditable ? (
            <SimpleRichEditor
              value={contentHtml}
              onChange={setContentHtml}
              readOnly={false}
            />
          ) : (
            <div
              className="opd-report-body min-h-[200px] rounded-[6px] border border-[#DCE2E6] bg-[#F7F9FA] p-5"
              dangerouslySetInnerHTML={{
                __html:
                  contentHtml.trim().length > 0
                    ? sanitizeReportHtml(contentHtml)
                    : "<p>No result entered yet.</p>",
              }}
            />
          )}

          {/* Role-aware action bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#DCE2E6] pt-4">
            <div className="text-[13px] text-[#64747C]">
              {isAdmin && "View only — admins cannot edit drafts or sign off reports."}
              {isLab && "Lab role — save drafts here. Only doctors can sign off."}
              {isDoctor && order.status === "signed_off" && !amendMode && "Signed reports are immutable; use Amend to create a new version."}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {latestVersion && (
                <Button
                  variant="outline"
                  onClick={() => {
                    setPrintVersion(latestVersion);
                    setPrintOpen(true);
                  }}
                >
                  Print A4
                </Button>
              )}

              {isEditableDraft && isLab && (
                <Button
                  onClick={() => void handleSaveDraft()}
                  disabled={isOffline || busy !== null}
                >
                  {busy === "draft" ? "Saving..." : "Save draft"}
                </Button>
              )}

              {isEditableDraft && isDoctor && (
                <>
                  <Button
                    variant="outline"
                    onClick={() => void handleSaveDraft()}
                    disabled={isOffline || busy !== null}
                  >
                    {busy === "draft" ? "Saving..." : "Save draft"}
                  </Button>
                  <Button
                    onClick={() => void handleSignOff()}
                    disabled={isOffline || busy !== null}
                  >
                    {busy === "sign" ? "Signing..." : "Sign off"}
                  </Button>
                </>
              )}

              {canAmend && !amendMode && (
                <Button
                  onClick={() => {
                    setAmendMode(true);
                    setNotice(null);
                  }}
                  disabled={isOffline}
                >
                  Amend report
                </Button>
              )}

              {canAmend && amendMode && (
                <>
                  <Button
                    variant="outline"
                    onClick={() => {
                      setAmendMode(false);
                      setAmendmentReason("");
                      if (latestVersion) setContentHtml(latestVersion.contentHtml);
                    }}
                    disabled={busy !== null}
                  >
                    Cancel
                  </Button>
                  <Button
                    onClick={() => void handleAmend()}
                    disabled={isOffline || busy !== null}
                  >
                    {busy === "amend" ? "Signing..." : "Sign amended report"}
                  </Button>
                </>
              )}
            </div>
          </div>
        </section>

        {/* Immutable version history */}
        {versions.length > 0 && (
          <div className="overflow-hidden rounded-[8px] border border-[#DCE2E6] bg-white">
            <button
              type="button"
              aria-expanded={versionsOpen}
              onClick={() => setVersionsOpen((open) => !open)}
              className="flex w-full items-center justify-between px-5 py-3 text-[14px] font-medium text-[#111C21] transition-colors duration-[120ms] hover:bg-[#EEF2F5] cursor-pointer"
            >
              <span className="tabular-nums">Versions ({versions.length})</span>
              <span className="text-[#0B5D6B]">{versionsOpen ? "Hide" : "Show"}</span>
            </button>

            {versionsOpen && (
              <div className="divide-y divide-[#DCE2E6] border-t border-[#DCE2E6]">
                {versions.map((ver) => (
                  <div
                    key={ver._id}
                    className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-[14px]"
                  >
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="font-medium tabular-nums text-[#111C21]">
                          v{ver.versionNumber}
                        </span>
                        <Badge variant={ver.isAmendment ? "warning" : "secondary"}>
                          {ver.isAmendment
                            ? "Amended"
                            : ver.status === "signed_off"
                              ? "Signed"
                              : "Draft"}
                        </Badge>
                      </div>
                      <div className="tabular-nums text-[12px] text-[#64747C]">
                        {ver.signedOffByName ?? ver.enteredByName} ·{" "}
                        {formatIstDateTime(ver.signedOffAt ?? ver.enteredAt)}
                        {ver.amendmentReason ? ` · ${ver.amendmentReason}` : ""}
                      </div>
                    </div>
                    <Button
                      variant="link"
                      size="sm"
                      onClick={() => {
                        setPrintVersion(ver);
                        setPrintOpen(true);
                      }}
                    >
                      View / Print
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {printVersion && (
        <ReportPrintSheet
          order={order}
          version={printVersion}
          originalSignedAt={originalSignedAt}
          open={printOpen}
          onOpenChange={setPrintOpen}
        />
      )}
    </div>
  );
}
