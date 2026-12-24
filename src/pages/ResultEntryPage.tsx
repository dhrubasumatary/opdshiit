import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { ArrowLeft, Printer } from "lucide-react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router";
import { api } from "../../convex/_generated/api";
import type { Doc, Id } from "../../convex/_generated/dataModel";
import {
  DEPARTMENT_LABELS,
  formatGenderShort,
  ORDER_STATUS_LABELS,
  type OrderStatusValue,
} from "../../convex/lib/constants";
import { extractErrorMessage } from "../App";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { useIsOffline } from "../components/OfflineBanner";
import { PatientStrip } from "../components/PatientStrip";
import { ReportPrintSheet } from "../components/ReportPrintSheet";
import { SimpleRichEditor } from "../components/SimpleRichEditor";
import { Alert, AlertDescription } from "../components/ui/alert";
import { Button } from "../components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "../components/ui/collapsible";
import { Input } from "../components/ui/input";
import { Kbd } from "../components/ui/kbd";
import { Label } from "../components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../components/ui/select";
import { Skeleton } from "../components/ui/skeleton";
import { StatusDot, type StatusTone } from "../components/ui/status-dot";
import { applyAbnormalHighlightsToHtml } from "../lib/abnormalHighlight";
import { formatIstDateTime } from "../lib/format";
import { sanitizeReportHtml } from "../lib/sanitizeHtml";
import { cn } from "../lib/utils";

export function orderStatusTone(status: OrderStatusValue): StatusTone {
  switch (status) {
    case "signed_off":
      return "ok";
    case "sample_collected":
      return "info";
    case "draft_entered":
      return "info";
    case "pending_sample":
      return "warn";
    case "cancelled":
      return "crit";
  }
}

export function ResultEntryPage() {
  const [searchParams] = useSearchParams();
  const orderIdParam = searchParams.get("orderId") as Id<"orders"> | null;

  if (!orderIdParam) {
    return <Navigate to="/worklist" replace />;
  }

  return <ResultEntryWorkspace orderId={orderIdParam} />;
}

export function ResultEntryWorkspace({
  orderId,
  embedded = false,
  onSelectOrder,
  onSignedAndNext,
  hasNextOrder = false,
  onDirtyChange,
}: {
  orderId: Id<"orders">;
  embedded?: boolean;
  onSelectOrder?: (nextOrderId: Id<"orders">) => void;
  onSignedAndNext?: () => void;
  hasNextOrder?: boolean;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const navigate = useNavigate();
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
  const collectLabSamples = useMutation(api.orders.collectLabSamples);
  const autoLoadedOrderRef = useRef<string | null>(null);

  const [contentHtml, setContentHtml] = useState("");
  const [selectedTemplateCode, setSelectedTemplateCode] = useState<string>("");
  const [amendMode, setAmendMode] = useState(false);
  const [amendmentReason, setAmendmentReason] = useState("");
  const [dirty, setDirty] = useState(false);
  const [versionsOpen, setVersionsOpen] = useState(false);
  const [printOpen, setPrintOpen] = useState(false);
  const [printVersion, setPrintVersion] = useState<Doc<"reportVersions"> | null>(
    null
  );
  const [confirmPrompt, setConfirmPrompt] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    onConfirm: () => void;
  } | null>(null);
  const [notice, setNotice] = useState<{
    kind: "success" | "error";
    text: string;
    nonce: number;
  } | null>(null);
  const [busy, setBusy] = useState<
    "collect" | "collectLab" | "draft" | "sign" | "amend" | null
  >(null);

  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  useEffect(() => {
    if (!dirty) return;
    function handleBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = "";
    }
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [dirty]);

  useEffect(() => {
    setVersionsOpen(false);
    setNotice(null);
  }, [orderId]);

  useEffect(() => {
    setAmendMode(false);
    setAmendmentReason("");
    setDirty(false);
    if (latestVersion) {
      setContentHtml(latestVersion.contentHtml);
      setSelectedTemplateCode(latestVersion.templateCode ?? "");
    } else {
      setContentHtml("");
      setSelectedTemplateCode("");
    }
  }, [orderId, latestVersion?._id]);

  // Pre-select ONLY an exact serviceCode template match (never fall back to an unrelated template).
  const defaultTemplate = useMemo(() => {
    if (!order || !activeTemplates) return null;
    return (
      activeTemplates.find((tpl) => tpl.serviceCode === order.serviceCode) ??
      null
    );
  }, [order, activeTemplates]);

  useEffect(() => {
    if (!latestVersion && !selectedTemplateCode && defaultTemplate) {
      setSelectedTemplateCode(defaultTemplate.code);
    }
  }, [latestVersion, selectedTemplateCode, defaultTemplate]);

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
      setDirty(false);
    }
  }, [order, me, defaultTemplate, latestVersion, contentHtml]);

  const originalSignedAt = useMemo(() => {
    const firstSigned = [...versions]
      .reverse()
      .find((v) => v.status === "signed_off" && !v.isAmendment);
    return firstSigned?.signedOffAt;
  }, [versions]);

  function showNotice(kind: "success" | "error", text: string) {
    setNotice({ kind, text, nonce: Date.now() });
  }

  function applySelectedTemplate() {
    if (!activeTemplates || !selectedTemplateCode) return;
    const tpl = activeTemplates.find((t) => t.code === selectedTemplateCode);
    if (!tpl) return;
    const doApply = () => {
      setContentHtml(tpl.contentHtml);
      setDirty(true);
      showNotice("success", `Loaded template ${tpl.code}.`);
    };
    if (dirty || contentHtml.trim().length > 0) {
      setConfirmPrompt({
        title: "Replace current report content?",
        description: `Loading template ${tpl.code} will replace the text currently in the editor.`,
        confirmLabel: "Replace content",
        onConfirm: doApply,
      });
      return;
    }
    doApply();
  }

  function guardNavigation(action: () => void) {
    if (!dirty) {
      action();
      return;
    }
    setConfirmPrompt({
      title: "Discard unsaved changes?",
      description:
        "You have unsaved report changes. Leaving now will discard them.",
      confirmLabel: "Discard",
      onConfirm: () => {
        setDirty(false);
        action();
      },
    });
  }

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

  async function handleCollectAllLab() {
    if (!order || isOffline) return;
    setNotice(null);
    setBusy("collectLab");
    try {
      const res = await collectLabSamples({ labNo: order.labNo });
      showNotice(
        "success",
        `Collected ${res.collectedCount} sample${res.collectedCount === 1 ? "" : "s"} for ${order.labNo}.`
      );
    } catch (err) {
      showNotice("error", extractErrorMessage(err, "Could not collect samples."));
    } finally {
      setBusy(null);
    }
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
      setDirty(false);
      showNotice("success", "Draft saved.");
    } catch (err) {
      showNotice("error", extractErrorMessage(err, "Could not save draft."));
    } finally {
      setBusy(null);
    }
  }

  async function handleSignOff(advance = false) {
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
      setDirty(false);
      if (advance && onSignedAndNext) {
        onSignedAndNext();
      } else {
        showNotice("success", `Signed off v${res.versionNumber}.`);
      }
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
      setDirty(false);
      setAmendMode(false);
      setAmendmentReason("");
      showNotice("success", `Signed amended report v${res.versionNumber}.`);
    } catch (err) {
      showNotice("error", extractErrorMessage(err, "Could not amend report."));
    } finally {
      setBusy(null);
    }
  }

  const shortcutRef = useRef({
    canSign: false,
    canSaveDraft: false,
    printOpen: false,
    handleSignOff,
    handleSaveDraft,
    hasNextOrder,
  });

  const isDoctor = me?.role === "doctor";
  const isLab = me?.role === "lab";
  const isAdmin = me?.role === "admin";
  const isEditableDraft =
    order !== null &&
    (order.status === "sample_collected" || order.status === "draft_entered") &&
    (isLab || isDoctor);

  shortcutRef.current = {
    canSign: isEditableDraft && isDoctor && !isOffline && busy === null,
    canSaveDraft: isEditableDraft && isLab && !isOffline && busy === null,
    printOpen,
    handleSignOff,
    handleSaveDraft,
    hasNextOrder,
  };

  useEffect(() => {
    function handleKey(event: KeyboardEvent) {
      if (!(event.ctrlKey || event.metaKey) || event.key !== "Enter") return;
      const state = shortcutRef.current;
      if (state.printOpen) return;
      if (state.canSign) {
        event.preventDefault();
        void state.handleSignOff(state.hasNextOrder);
      } else if (state.canSaveDraft) {
        event.preventDefault();
        void state.handleSaveDraft();
      }
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, []);

  if (reportData === undefined) {
    return (
      <div className="space-y-4 p-6" aria-busy="true">
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-72 w-full rounded-lg" />
      </div>
    );
  }

  if (order === null) {
    return (
      <div className="space-y-3 p-6">
        <Alert variant="destructive">
          <AlertDescription>Order was not found.</AlertDescription>
        </Alert>
        {!embedded && (
          <Button variant="outline" size="sm" asChild>
            <Link to="/worklist">Back to Worklist</Link>
          </Button>
        )}
      </div>
    );
  }

  const canAmend = order.status === "signed_off" && isDoctor;
  const editorEditable = isEditableDraft || (canAmend && amendMode);
  const canCollectCurrentOrder =
    order.status === "pending_sample" &&
    (isLab ||
      isAdmin ||
      (isDoctor &&
        (order.department === "radiology" || order.department === "procedure")));
  const pendingSiblingCount = (siblings ?? []).filter(
    (s) => s.status === "pending_sample"
  ).length;
  const readOnlyHtml = applyAbnormalHighlightsToHtml(
    contentHtml.trim().length > 0
      ? sanitizeReportHtml(contentHtml)
      : "<p>No result entered yet.</p>",
    order.patientSnapshot.gender
  );

  return (
    <div className="flex h-full min-h-0 flex-col bg-card">
      <PatientStrip
        patient={{
          name: order.patientSnapshot.fullName,
          ageLabel: order.patientSnapshot.ageLabel,
          sex: formatGenderShort(order.patientSnapshot.gender),
          uhid: order.patientSnapshot.uhid,
          duesPaise: patient?.duesPaise ?? 0,
        }}
        actions={
          !embedded ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => guardNavigation(() => navigate("/worklist"))}
            >
              <ArrowLeft className="size-3.5" strokeWidth={1.6} />
              Worklist
            </Button>
          ) : undefined
        }
      />

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-xl font-semibold text-foreground">
                {order.serviceName}
              </h1>
              <StatusDot
                tone={orderStatusTone(order.status)}
                label={ORDER_STATUS_LABELS[order.status]}
              />
            </div>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
              <span className="opd-mono">{order.labNo}</span>
              <span>·</span>
              <span className="opd-mono">{order.serviceCode}</span>
              <span>·</span>
              <span>{DEPARTMENT_LABELS[order.department]}</span>
              {order.sampleType && (
                <>
                  <span>·</span>
                  <span>{order.sampleType}</span>
                </>
              )}
              {order.sampleCollectedAt && (
                <>
                  <span>·</span>
                  <span className="tabular-nums">
                    Sample {formatIstDateTime(order.sampleCollectedAt)}
                  </span>
                </>
              )}
            </p>
          </div>
        </div>

        {siblings && siblings.length > 1 && (
          <div className="flex flex-wrap items-center gap-1.5 border-b border-border pb-3">
            <span className="mr-1 text-xs text-muted-foreground">
              Same Lab No
            </span>
            {siblings.map((sib) => {
              const active = sib._id === order._id;
              return (
                <Button
                  key={sib._id}
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    if (active) return;
                    guardNavigation(() => {
                      if (onSelectOrder) {
                        onSelectOrder(sib._id);
                      } else {
                        navigate(`/result-entry?orderId=${sib._id}`);
                      }
                    });
                  }}
                  className={cn(
                    "h-7 rounded-full border-border bg-background px-2.5",
                    active &&
                      "border-primary bg-accent text-foreground hover:bg-accent"
                  )}
                >
                  <StatusDot
                    tone={orderStatusTone(sib.status)}
                    label={ORDER_STATUS_LABELS[sib.status]}
                    dotOnly
                  />
                  <span className="opd-mono text-xs">{sib.serviceCode}</span>
                </Button>
              );
            })}
          </div>
        )}

        {notice && (
          <Alert
            key={notice.nonce}
            variant={notice.kind === "error" ? "destructive" : "success"}
            className={notice.kind === "success" ? "opd-feedback-wash" : undefined}
          >
            <AlertDescription>{notice.text}</AlertDescription>
          </Alert>
        )}

        {order.status === "pending_sample" && (
          <Alert variant="warning">
            <AlertDescription>
              {order.department === "radiology" ||
              order.department === "procedure"
                ? "Order has not been started yet."
                : "Sample has not been collected yet. Collect it before entering results."}
            </AlertDescription>
            {canCollectCurrentOrder && (
              <div className="flex flex-wrap items-center gap-2">
                {(isLab || isAdmin) && pendingSiblingCount > 1 && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={isOffline || busy !== null}
                    onClick={() => void handleCollectAllLab()}
                  >
                    {busy === "collectLab"
                      ? "Collecting..."
                      : `Collect all (${pendingSiblingCount})`}
                  </Button>
                )}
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
              </div>
            )}
          </Alert>
        )}

        {editorEditable && (
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={selectedTemplateCode}
              onValueChange={setSelectedTemplateCode}
              disabled={isOffline || busy !== null}
            >
              <SelectTrigger
                className="w-72 text-sm"
                aria-label="Select template"
              >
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
              disabled={!selectedTemplateCode || isOffline || busy !== null}
              onClick={applySelectedTemplate}
            >
              Load template
            </Button>
          </div>
        )}

        {order.status === "signed_off" && latestVersion && !amendMode && (
          <Alert variant="success">
            <AlertDescription>
              Signed by{" "}
              <strong className="font-semibold">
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
            </AlertDescription>
          </Alert>
        )}

        {amendMode && (
          <Alert variant="warning" className="block space-y-1.5">
            <Label htmlFor="amend-reason" className="text-warning">
              Amendment reason (required — previous signed version stays immutable)
            </Label>
            <Input
              id="amend-reason"
              value={amendmentReason}
              onChange={(e) => {
                setAmendmentReason(e.target.value);
                setDirty(true);
              }}
              placeholder="Explain why this signed report is being amended (min 5 characters)"
              disabled={isOffline || busy !== null}
              className="bg-card"
            />
          </Alert>
        )}

        {editorEditable ? (
          <SimpleRichEditor
            value={contentHtml}
            onChange={(html) => {
              setContentHtml(html);
              setDirty(true);
            }}
            readOnly={false}
            patientGender={order.patientSnapshot.gender}
          />
        ) : (
          <div
            className="opd-report-body min-h-48 rounded-lg border border-border bg-ledger p-5"
            dangerouslySetInnerHTML={{ __html: readOnlyHtml }}
          />
        )}

        {versions.length > 0 && (
          <Collapsible
            open={versionsOpen}
            onOpenChange={setVersionsOpen}
            className="border-t border-border pt-4"
          >
            <CollapsibleTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                className="flex w-full justify-between px-0 hover:bg-transparent"
              >
                <span className="text-sm font-medium text-secondary-foreground tabular-nums">
                  Versions ({versions.length})
                </span>
                <span className="text-xs font-medium text-primary">
                  {versionsOpen ? "Hide" : "Show"}
                </span>
              </Button>
            </CollapsibleTrigger>

            <CollapsibleContent className="mt-2 divide-y divide-border border-y border-border">
              {versions.map((ver) => (
                <div
                  key={ver._id}
                  className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-sm"
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2.5">
                      <span className="opd-mono text-xs font-medium text-foreground">
                        v{ver.versionNumber}
                      </span>
                      <StatusDot
                        tone={
                          ver.isAmendment
                            ? "warn"
                            : ver.status === "signed_off"
                              ? "ok"
                              : "info"
                        }
                        label={
                          ver.isAmendment
                            ? "Amended"
                            : ver.status === "signed_off"
                              ? "Signed"
                              : "Draft"
                        }
                      />
                    </div>
                    <div className="text-xs text-muted-foreground tabular-nums">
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
            </CollapsibleContent>
          </Collapsible>
        )}
      </div>

      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-border bg-ledger px-6 py-3">
        <div className="text-xs text-muted-foreground">
          {dirty ? (
            <span className="font-medium text-warning">Unsaved changes</span>
          ) : (
            <>
              {isAdmin && "View only — admins cannot edit drafts or sign off."}
              {isLab && "Lab role — save drafts here. Only doctors can sign off."}
              {isDoctor &&
                order.status === "signed_off" &&
                !amendMode &&
                "Signed reports are immutable; use Amend to create a new version."}
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {latestVersion && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setPrintVersion(latestVersion);
                setPrintOpen(true);
              }}
            >
              <Printer className="size-3.5" strokeWidth={1.6} />
              Print A4
            </Button>
          )}

          {isEditableDraft && isLab && (
            <Button
              size="sm"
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
                size="sm"
                onClick={() => void handleSaveDraft()}
                disabled={isOffline || busy !== null}
              >
                {busy === "draft" ? "Saving..." : "Save draft"}
              </Button>
              <Button
                size="sm"
                onClick={() => void handleSignOff(hasNextOrder)}
                disabled={isOffline || busy !== null}
              >
                <span>
                  {busy === "sign"
                    ? "Signing..."
                    : hasNextOrder
                      ? "Sign off & next"
                      : "Sign off"}
                </span>
                <Kbd className="border-primary-foreground/25 bg-primary-foreground/10 text-primary-foreground">
                  Ctrl+↵
                </Kbd>
              </Button>
            </>
          )}

          {canAmend && !amendMode && (
            <Button
              size="sm"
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
                size="sm"
                onClick={() => {
                  setAmendMode(false);
                  setAmendmentReason("");
                  setDirty(false);
                  if (latestVersion) setContentHtml(latestVersion.contentHtml);
                }}
                disabled={busy !== null}
              >
                Cancel
              </Button>
              <Button
                size="sm"
                onClick={() => void handleAmend()}
                disabled={isOffline || busy !== null}
              >
                {busy === "amend" ? "Signing..." : "Sign amended report"}
              </Button>
            </>
          )}
        </div>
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

      <ConfirmDialog
        open={confirmPrompt !== null}
        title={confirmPrompt?.title ?? ""}
        description={confirmPrompt?.description ?? ""}
        confirmLabel={confirmPrompt?.confirmLabel ?? "Confirm"}
        cancelLabel="Cancel"
        destructive
        onCancel={() => setConfirmPrompt(null)}
        onConfirm={() => {
          const run = confirmPrompt?.onConfirm;
          setConfirmPrompt(null);
          run?.();
        }}
      />
    </div>
  );
}
