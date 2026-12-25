import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { ArrowLeft, FileCheck2, FileText, FlaskConical, Printer, Save } from "lucide-react";
import { motion } from "motion/react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router";
import { toast } from "sonner";
import { api } from "../../convex/_generated/api";
import type { Doc, Id } from "../../convex/_generated/dataModel";
import {
  formatGenderShort,
  ORDER_STATUS_LABELS,
  stripRoleSuffix,
  type OrderStatusValue,
} from "../../convex/lib/constants";
import { hasMeaningfulHtmlContent } from "../../convex/lib/html";
import { extractErrorMessage } from "../App";
import { ActionStateButton, CopyChip } from "../components/ActionStateButton";
import { AttachmentOcrPanel } from "../components/AttachmentOcrPanel";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { DepartmentDot } from "../components/DepartmentBadge";
import { useIsOffline } from "../components/OfflineBanner";
import { OrderStageStatus } from "../components/OrderStageStatus";
import { PatientStrip } from "../components/PatientStrip";
import { ReportPrintSheet } from "../components/ReportPrintSheet";
import { ResultRowsGrid } from "../components/ResultRowsGrid";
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
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "../components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../components/ui/select";
import { Skeleton } from "../components/ui/skeleton";
import { ScrollArea } from "../components/ui/scroll-area";
import { StatusDot, type StatusTone } from "../components/ui/status-dot";
import { applyAbnormalHighlightsToHtml } from "../lib/abnormalHighlight";
import { formatIstDateTime, formatPaise } from "../lib/format";
import { DUR, EASE_CLINICAL, SPRING_THUMB, useActionFeedback } from "../lib/motion";
import {
  parseStructuredReportTable,
  serializeStructuredReportTable,
} from "../lib/reportTable";
import { sanitizeReportHtml } from "../lib/sanitizeHtml";
import { useSession } from "../lib/session";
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
  const { user: me, canQuery } = useSession();
  const isOffline = useIsOffline();
  const saveKeyLabel =
    typeof navigator !== "undefined" &&
    /Mac|iPhone|iPad|iPod/i.test(navigator.platform ?? navigator.userAgent)
      ? "⌘↵"
      : "Ctrl+↵";
  const reportData = useQuery(
    api.reports.getByOrder,
    canQuery ? { orderId } : "skip"
  );
  const order = reportData?.order ?? null;
  const versions = reportData?.versions ?? [];
  const latestVersion = reportData?.latestVersion ?? null;

  const patient = useQuery(
    api.patients.getById,
    canQuery && order ? { patientId: order.patientId } : "skip"
  );

  const siblings = useQuery(
    api.orders.listByLabNo,
    canQuery && order ? { labNo: order.labNo } : "skip"
  );

  const activeTemplates = useQuery(
    api.templates.listActive,
    canQuery && order ? { department: order.department } : "skip"
  );

  const saveDraft = useMutation(api.reports.saveDraft);
  const signOff = useMutation(api.reports.signOff);
  const amendSignedReport = useMutation(api.reports.amendSignedReport);
  const collectSample = useMutation(api.orders.collectSample);
  const collectLabSamples = useMutation(api.orders.collectLabSamples);
  const autoLoadedOrderRef = useRef<string | null>(null);

  const [contentHtml, setContentHtml] = useState("");
  const [selectedTemplateCode, setSelectedTemplateCode] = useState<string>("");
  const [forceFreeText, setForceFreeText] = useState(false);
  const [ocrReviewIds, setOcrReviewIds] = useState<Set<string>>(() => new Set());
  const [flashRowIds, setFlashRowIds] = useState<Set<string>>(() => new Set());
  const [amendMode, setAmendMode] = useState(false);
  const [amendmentReason, setAmendmentReason] = useState("");
  const [templateOpen, setTemplateOpen] = useState(false);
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
  const [busy, setBusy] = useState<
    "collect" | "collectLab" | "draft" | "sign" | "amend" | null
  >(null);
  const draftFeedback = useActionFeedback();
  const signFeedback = useActionFeedback();
  const collectFeedback = useActionFeedback();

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
    setForceFreeText(false);
    setOcrReviewIds(new Set());
    setFlashRowIds(new Set());
    autoLoadedOrderRef.current = null;
  }, [orderId]);

  useEffect(() => {
    setAmendMode(false);
    setAmendmentReason("");
    setDirty(false);
    if (latestVersion) {
      setContentHtml(latestVersion.contentHtml);
      setSelectedTemplateCode(latestVersion.templateCode ?? "");
      setOcrReviewIds(
        new Set(
          latestVersion.status === "draft"
            ? latestVersion.unverifiedOcrRowIds ?? []
            : []
        )
      );
    } else {
      setContentHtml("");
      setSelectedTemplateCode("");
      setOcrReviewIds(new Set());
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
    if (!order || !defaultTemplate || latestVersion) return;
    const isEditableRole = me.role === "lab" || me.role === "doctor";
    const isEditableStatus =
      order.status === "pending_sample" ||
      order.status === "sample_collected" ||
      order.status === "draft_entered";
    if (!isEditableRole || !isEditableStatus) return;
    if (autoLoadedOrderRef.current === order._id) return;
    if (contentHtml.trim() === "") {
      autoLoadedOrderRef.current = order._id;
      setContentHtml(defaultTemplate.contentHtml);
      setSelectedTemplateCode(defaultTemplate.code);
      setDirty(false);
    }
  }, [order, me.role, defaultTemplate, latestVersion, contentHtml]);

  const originalSignedAt = useMemo(() => {
    const firstSigned = [...versions]
      .reverse()
      .find((v) => v.status === "signed_off" && !v.isAmendment);
    return firstSigned?.signedOffAt;
  }, [versions]);

  const parsedTable = useMemo(
    () => (forceFreeText ? null : parseStructuredReportTable(contentHtml)),
    [contentHtml, forceFreeText]
  );

  const hasReportContent = useMemo(() => {
    if (parsedTable) {
      return parsedTable.rows.some((r) => r.result.trim().length > 0);
    }
    return hasMeaningfulHtmlContent(contentHtml);
  }, [contentHtml, parsedTable]);

  const hasUnconfirmedOcr = ocrReviewIds.size > 0;

  function handleStructuredRowChange(rowId: string, nextValue: string) {
    if (!parsedTable) return;
    const nextRows = parsedTable.rows.map((r) =>
      r.id === rowId ? { ...r, result: nextValue } : r
    );
    setContentHtml(serializeStructuredReportTable(parsedTable, nextRows));
    setDirty(true);
  }

  function handleApplyOcrMatches(
    updates: Array<{ rowId: string; value: string; needsReview: boolean }>
  ) {
    if (!parsedTable) return;
    const updateMap = new Map(updates.map((u) => [u.rowId, u]));
    const nextRows = parsedTable.rows.map((row) => {
      const upd = updateMap.get(row.id);
      return upd ? { ...row, result: upd.value } : row;
    });
    setOcrReviewIds((prev) => {
      const next = new Set(prev);
      for (const u of updates) {
        if (u.needsReview) next.add(u.rowId);
        else next.delete(u.rowId);
      }
      return next;
    });
    const touchedIds = new Set(updates.map((u) => u.rowId));
    setFlashRowIds(touchedIds);
    window.setTimeout(() => setFlashRowIds(new Set()), 650);
    setContentHtml(serializeStructuredReportTable(parsedTable, nextRows));
    setDirty(true);
  }

  function showNotice(kind: "success" | "error", text: string) {
    if (kind === "error") toast.error(text);
    else toast.success(text);
  }

  function applySelectedTemplate() {
    if (!activeTemplates || !selectedTemplateCode) return;
    const tpl = activeTemplates.find((t) => t.code === selectedTemplateCode);
    if (!tpl) return;
    const doApply = () => {
      setContentHtml(tpl.contentHtml);
      setOcrReviewIds(new Set());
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
    setBusy("collect");
    try {
      await collectSample({
        orderId: order._id,
        expectedVersion: order.version,
      });
      showNotice(
        "success",
        order.department === "radiology" || order.department === "procedure"
          ? `Started ${order.serviceCode}`
          : `Sample taken · ${order.serviceCode}`
      );
      collectFeedback.flashSuccess();
    } catch (err) {
      collectFeedback.flashError();
      showNotice("error", extractErrorMessage(err, "Could not collect sample."));
    } finally {
      setBusy(null);
    }
  }

  async function handleCollectAllLab() {
    if (!order || isOffline) return;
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
    if (!hasReportContent) {
      showNotice("error", "Enter report findings before saving a draft.");
      return;
    }
    setBusy("draft");
    try {
      await saveDraft({
        orderId: order._id,
        expectedVersion: order.version,
        contentHtml,
        templateCode: selectedTemplateCode || undefined,
        unverifiedOcrRowIds: Array.from(ocrReviewIds),
      });
      setDirty(false);
      draftFeedback.flashSuccess();
      showNotice("success", "Saved draft · Awaiting Doctor sign-off");
    } catch (err) {
      draftFeedback.flashError();
      showNotice("error", extractErrorMessage(err, "Could not save draft."));
    } finally {
      setBusy(null);
    }
  }

  async function executeSignOff(advance = false) {
    if (!order || isOffline) return;
    setBusy("sign");
    try {
      await signOff({
        orderId: order._id,
        expectedVersion: order.version,
        contentHtml,
        templateCode: selectedTemplateCode || undefined,
        unverifiedOcrRowIds: Array.from(ocrReviewIds),
      });
      setDirty(false);
      setOcrReviewIds(new Set());
      signFeedback.flashSuccess();
      showNotice("success", "Signed · Ready to print at Front desk");
      if (advance && onSignedAndNext) {
        await new Promise((resolve) => window.setTimeout(resolve, 220));
        onSignedAndNext();
      }
    } catch (err) {
      signFeedback.flashError();
      showNotice("error", extractErrorMessage(err, "Could not sign off report."));
    } finally {
      setBusy(null);
    }
  }

  async function handleSignOff(advance = false) {
    if (!order || isOffline) return;
    if (!hasReportContent) {
      showNotice("error", "Cannot sign off an empty report.");
      return;
    }
    if (hasUnconfirmedOcr) {
      showNotice(
        "error",
        `Verify ${ocrReviewIds.size} scanned value${ocrReviewIds.size === 1 ? "" : "s"} before signing off.`
      );
      return;
    }
    const blankRowCount = parsedTable
      ? parsedTable.rows.filter((r) => r.result.trim().length === 0).length
      : 0;
    const isSpecimenPending =
      order.status === "pending_sample" &&
      order.department !== "radiology" &&
      order.department !== "procedure";

    if (isSpecimenPending || blankRowCount > 0) {
      const reasons: string[] = [];
      if (isSpecimenPending) {
        reasons.push("Sample collection time is not recorded.");
      }
      if (blankRowCount > 0) {
        reasons.push(
          `${blankRowCount} parameter row${blankRowCount === 1 ? " is" : "s are"} blank.`
        );
      }
      setConfirmPrompt({
        title: "Sign off report with missing details?",
        description: reasons.join(" "),
        confirmLabel: advance && hasNextOrder ? "Sign off & next" : "Sign off",
        onConfirm: () => {
          void executeSignOff(advance);
        },
      });
      return;
    }

    await executeSignOff(advance);
  }

  async function handleAmend() {
    if (!order || isOffline) return;
    if (hasUnconfirmedOcr) {
      showNotice(
        "error",
        `Verify ${ocrReviewIds.size} scanned value${ocrReviewIds.size === 1 ? "" : "s"} before signing.`
      );
      return;
    }
    if (amendmentReason.trim().length < 5) {
      showNotice("error", "Amendment reason must be at least 5 characters.");
      return;
    }
    if (!hasReportContent) {
      showNotice("error", "Amended report content cannot be empty.");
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
      setOcrReviewIds(new Set());
      setAmendMode(false);
      setAmendmentReason("");
      showNotice("success", `Amended v${res.versionNumber} signed.`);
    } catch (err) {
      showNotice("error", extractErrorMessage(err, "Could not amend report."));
    } finally {
      setBusy(null);
    }
  }

  const shortcutRef = useRef({
    canSign: false,
    canAmendSign: false,
    canSaveDraft: false,
    printOpen: false,
    handleSignOff,
    handleAmend,
    handleSaveDraft,
    hasNextOrder,
  });

  const isDoctor = me.role === "doctor";
  const isLab = me.role === "lab";
  const isAdmin = me.role === "admin";
  const isEditableDraft =
    order !== null &&
    (order.status === "pending_sample" ||
      order.status === "sample_collected" ||
      order.status === "draft_entered") &&
    (isLab || isDoctor);

  shortcutRef.current = {
    canSign:
      isEditableDraft &&
      isDoctor &&
      !isOffline &&
      busy === null &&
      hasReportContent &&
      !hasUnconfirmedOcr,
    canAmendSign:
      order?.status === "signed_off" &&
      isDoctor &&
      amendMode &&
      !isOffline &&
      busy === null &&
      hasReportContent &&
      !hasUnconfirmedOcr,
    canSaveDraft:
      isEditableDraft && isLab && !isOffline && busy === null && hasReportContent,
    printOpen,
    handleSignOff,
    handleAmend,
    handleSaveDraft,
    hasNextOrder,
  };

  useEffect(() => {
    function handleKey(event: KeyboardEvent) {
      if (!(event.ctrlKey || event.metaKey) || event.key !== "Enter") return;
      const state = shortcutRef.current;
      if (
        state.printOpen ||
        document.querySelector('[role="dialog"], [role="alertdialog"]')
      ) {
        return;
      }
      if (state.canSign) {
        event.preventDefault();
        void state.handleSignOff(state.hasNextOrder);
      } else if (state.canAmendSign) {
        event.preventDefault();
        void state.handleAmend();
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
  const liveGender =
    order.status !== "signed_off" && patient
      ? patient.gender
      : order.patientSnapshot.gender;
  const readOnlyHtml = applyAbnormalHighlightsToHtml(
    contentHtml.trim().length > 0
      ? sanitizeReportHtml(contentHtml)
      : "<p>No result entered yet.</p>",
    liveGender
  );

  return (
    <div
      className={cn(
        "opd-inset-card flex flex-col overflow-hidden rounded-2xl lg:h-full lg:min-h-0"
      )}
    >
      {!embedded && (
        <PatientStrip
          patient={{
            name: order.patientSnapshot.fullName,
            ageLabel: order.patientSnapshot.ageLabel,
            sex: formatGenderShort(order.patientSnapshot.gender),
            uhid: order.patientSnapshot.uhid,
            duesPaise: patient?.duesPaise ?? 0,
          }}
          actions={
            <Button
              variant="ghost"
              size="sm"
              onClick={() => guardNavigation(() => navigate("/worklist"))}
            >
              <ArrowLeft className="size-3.5" />
              Worklist
            </Button>
          }
        />
      )}

      <ScrollArea className="min-h-0 flex-1">
        <motion.div
          key={order._id}
          initial={{ opacity: 0.9, y: 2 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: DUR.micro, ease: EASE_CLINICAL }}
          className="px-5 py-4 sm:px-6"
        >
        <div className="mx-auto max-w-4xl space-y-4">
          <div className="space-y-1.5">
            {embedded && (
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground tabular-nums">
                <span className="font-medium text-foreground">
                  {order.patientSnapshot.fullName}
                </span>
                <span>
                  {order.patientSnapshot.ageLabel} ·{" "}
                  {formatGenderShort(order.patientSnapshot.gender)}
                </span>
                <span className="opd-mono">{order.patientSnapshot.uhid}</span>
                {(patient?.duesPaise ?? 0) > 0 && (
                  <span className="font-medium text-warning">
                    Due {formatPaise(patient!.duesPaise)}
                  </span>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-xl font-semibold tracking-tight text-foreground">
                {order.serviceName}
              </h1>
              <OrderStageStatus
                total={1}
                pendingSample={order.status === "pending_sample" ? 1 : 0}
                sampleCollected={order.status === "sample_collected" ? 1 : 0}
                draft={order.status === "draft_entered" ? 1 : 0}
                signed={order.status === "signed_off" ? 1 : 0}
                hasOnlyDirectOrders={
                  order.department === "radiology" ||
                  order.department === "procedure"
                }
              />
            </div>

            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground">
              <CopyChip value={order.labNo} />
              <span className="inline-flex items-center gap-1.5">
                <DepartmentDot department={order.department} />
                <span className="opd-mono">{order.serviceCode}</span>
              </span>
              {order.sampleType && <span>{order.sampleType}</span>}
              {order.status === "signed_off" && latestVersion && (
                <span className="text-success tabular-nums">
                  Signed by{" "}
                  {latestVersion.signedOffByName
                    ? stripRoleSuffix(latestVersion.signedOffByName)
                    : "Doctor"}
                  {latestVersion.signedOffAt
                    ? ` · ${formatIstDateTime(latestVersion.signedOffAt)}`
                    : ""}
                  {` · v${latestVersion.versionNumber}`}
                </span>
              )}
            </div>
          </div>

          {siblings && siblings.length > 1 && (
            <div className="flex flex-wrap items-center gap-1.5 border-b border-border/60 pb-3">
              {siblings.map((sib) => {
                const active = sib._id === order._id;
                return (
                  <Button
                    key={sib._id}
                    type="button"
                    variant="ghost"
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
                      "relative rounded-full px-2.5",
                      active
                        ? "text-foreground hover:bg-transparent"
                        : "bg-muted/50 text-secondary-foreground hover:bg-hover"
                    )}
                  >
                    {active && (
                      <motion.span
                        layoutId="sibling-active-pill"
                        transition={SPRING_THUMB}
                        aria-hidden="true"
                        className="opd-glass-thumb pointer-events-none absolute inset-0 rounded-full"
                      />
                    )}
                    <span className="relative z-10 inline-flex items-center gap-1.5">
                      <StatusDot
                        tone={orderStatusTone(sib.status)}
                        label={ORDER_STATUS_LABELS[sib.status]}
                        dotOnly
                      />
                      <span className="opd-mono text-xs">{sib.serviceCode}</span>
                    </span>
                  </Button>
                );
              })}
            </div>
          )}

          {order.status === "pending_sample" && (
            <div
              data-tour="re-collect-bar"
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border-l-2 border-l-warning bg-warning-bg/50 px-3.5 py-2.5 text-xs"
            >
              <span className="font-medium text-warning">
                {order.department === "radiology" ||
                order.department === "procedure"
                  ? "Not marked started"
                  : "Sample pending"}
              </span>
              {canCollectCurrentOrder && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {(isLab || isAdmin) && pendingSiblingCount > 1 && (
                    <ActionStateButton
                      variant="outline"
                      size="sm"
                      state={busy === "collectLab" ? "loading" : "idle"}
                      idleIcon={FlaskConical}
                      loadingLabel="Saving..."
                      disabled={isOffline || busy !== null}
                      onClick={() => void handleCollectAllLab()}
                    >
                      All ({pendingSiblingCount})
                    </ActionStateButton>
                  )}
                  <ActionStateButton
                    variant="outline"
                    size="sm"
                    state={busy === "collect" ? "loading" : collectFeedback.state}
                    idleIcon={FlaskConical}
                    loadingLabel="Saving..."
                    successLabel="Saved"
                    disabled={isOffline || busy !== null}
                    onClick={() => void handleCollectSample()}
                  >
                    {order.department === "radiology" ||
                    order.department === "procedure"
                      ? "Mark started"
                      : "Mark taken"}
                  </ActionStateButton>
                </div>
              )}
            </div>
          )}

          {/* Compact utility row (template popover + scan trigger) */}
          <div className="flex flex-wrap items-center gap-2">
            {editorEditable &&
              (contentHtml.trim() === "" && !defaultTemplate ? (
                <div className="flex flex-wrap items-center gap-2">
                  <Select
                    value={selectedTemplateCode}
                    onValueChange={setSelectedTemplateCode}
                    disabled={isOffline || busy !== null}
                  >
                    <SelectTrigger
                      className="w-auto min-w-60 max-w-sm text-sm"
                      aria-label="Select template"
                    >
                      <SelectValue placeholder="Choose template" />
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
                    Load
                  </Button>
                </div>
              ) : (
                <Popover open={templateOpen} onOpenChange={setTemplateOpen}>
                  <PopoverTrigger asChild>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={isOffline || busy !== null}
                      className="gap-1.5 text-secondary-foreground"
                    >
                      <FileText className="size-3.5" />
                      <span>Template</span>
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent align="start" className="w-80 space-y-2.5 p-3">
                    <Select
                      value={selectedTemplateCode}
                      onValueChange={setSelectedTemplateCode}
                      disabled={isOffline || busy !== null}
                    >
                      <SelectTrigger className="w-full text-sm">
                        <SelectValue placeholder="Choose template" />
                      </SelectTrigger>
                      <SelectContent>
                        {(activeTemplates ?? []).length === 0 ? (
                          <SelectItem value="none" disabled>
                            No templates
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
                    <div className="flex justify-end">
                      <Button
                        size="sm"
                        disabled={!selectedTemplateCode || isOffline || busy !== null}
                        onClick={() => {
                          setTemplateOpen(false);
                          applySelectedTemplate();
                        }}
                      >
                        Load template
                      </Button>
                    </div>
                  </PopoverContent>
                </Popover>
              ))}

            <AttachmentOcrPanel
              labNo={order.labNo}
              patientId={order.patientId}
              structuredRows={parsedTable ? parsedTable.rows : null}
              canWrite={editorEditable}
              isOffline={isOffline}
              onApplyMatches={handleApplyOcrMatches}
            />
          </div>

          {amendMode && (
            <Alert variant="warning" className="block space-y-1.5">
              <Label htmlFor="amend-reason" className="text-warning">
                Amendment reason
              </Label>
              <Input
                id="amend-reason"
                value={amendmentReason}
                onChange={(e) => {
                  setAmendmentReason(e.target.value);
                  setDirty(true);
                }}
                placeholder="Min 5 characters"
                disabled={isOffline || busy !== null}
                className="bg-card"
              />
            </Alert>
          )}

        {editorEditable ? (
          parsedTable ? (
            <ResultRowsGrid
              headers={parsedTable.headers}
              hasUnitColumn={parsedTable.hasUnitColumn}
              rows={parsedTable.rows}
              patientGender={liveGender}
              disabled={isOffline || busy !== null}
              reviewRowIds={ocrReviewIds}
              flashRowIds={flashRowIds}
              onChangeRow={handleStructuredRowChange}
              onConfirmReviewRow={(rowId) =>
                setOcrReviewIds((prev) => {
                  const next = new Set(prev);
                  next.delete(rowId);
                  return next;
                })
              }
              onConfirmAllReviews={() => setOcrReviewIds(new Set())}
              onSwitchToFreeText={() => setForceFreeText(true)}
            />
          ) : (
            <div className="space-y-1.5">
              {forceFreeText && (
                <div className="flex justify-end">
                  <Button
                    type="button"
                    variant="link"
                    size="sm"
                    onClick={() => setForceFreeText(false)}
                    className="h-6 px-0 text-xs"
                  >
                    Switch to structured grid
                  </Button>
                </div>
              )}
              <SimpleRichEditor
                value={contentHtml}
                onChange={(html) => {
                  setContentHtml(html);
                  setDirty(true);
                }}
                readOnly={false}
                patientGender={liveGender}
              />
            </div>
          )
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
                  History ({versions.length})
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
                      {stripRoleSuffix(
                        ver.signedOffByName ?? ver.enteredByName
                      )}{" "}
                      · {formatIstDateTime(ver.signedOffAt ?? ver.enteredAt)}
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
                    Print
                  </Button>
                </div>
              ))}
            </CollapsibleContent>
          </Collapsible>
        )}
        </div>
        </motion.div>
      </ScrollArea>

      <div
        data-tour="re-editor-dock"
        className="opd-glass-dock flex shrink-0 flex-wrap items-center justify-between gap-2 px-5 py-2.5 max-lg:sticky max-lg:bottom-0 sm:px-6"
      >
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          {hasUnconfirmedOcr ? (
            <span className="font-medium text-warning tabular-nums">
              Check {ocrReviewIds.size} scanned value
              {ocrReviewIds.size === 1 ? "" : "s"}
            </span>
          ) : isEditableDraft && !hasReportContent && parsedTable ? (
            <span>Enter at least 1 result.</span>
          ) : dirty ? (
            <span className="font-medium text-warning">Unsaved</span>
          ) : isAdmin ? (
            <span>View only</span>
          ) : isLab && order.status !== "signed_off" ? (
            <span>Pending doctor sign-off</span>
          ) : null}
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
              <Printer className="size-3.5" />
              Print
            </Button>
          )}

          {isEditableDraft && isLab && (
            <ActionStateButton
              size="sm"
              state={busy === "draft" ? "loading" : draftFeedback.state}
              idleIcon={Save}
              loadingLabel="Saving..."
              successLabel="Saved"
              onClick={() => void handleSaveDraft()}
              disabled={isOffline || busy !== null || !hasReportContent}
            >
              Save draft
            </ActionStateButton>
          )}

          {isEditableDraft && isDoctor && (
            <>
              <ActionStateButton
                variant="outline"
                size="sm"
                state={busy === "draft" ? "loading" : draftFeedback.state}
                idleIcon={Save}
                loadingLabel="Saving..."
                successLabel="Saved"
                onClick={() => void handleSaveDraft()}
                disabled={isOffline || busy !== null || !hasReportContent}
              >
                Save draft
              </ActionStateButton>
              <ActionStateButton
                size="sm"
                state={busy === "sign" ? "loading" : signFeedback.state}
                idleIcon={FileCheck2}
                loadingLabel="Signing..."
                successLabel="Signed"
                onClick={() => void handleSignOff(hasNextOrder)}
                disabled={
                  isOffline ||
                  busy !== null ||
                  !hasReportContent ||
                  hasUnconfirmedOcr
                }
              >
                <span className="inline-flex items-center gap-2">
                  <span>{hasNextOrder ? "Sign off & next" : "Sign off"}</span>
                  <Kbd className="border-primary-foreground/25 bg-primary-foreground/15 text-primary-foreground">
                    {saveKeyLabel}
                  </Kbd>
                </span>
              </ActionStateButton>
            </>
          )}

          {canAmend && !amendMode && (
            <Button
              size="sm"
              onClick={() => {
                setAmendMode(true);
              }}
              disabled={isOffline}
            >
              Amend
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
              <ActionStateButton
                size="sm"
                state={busy === "amend" ? "loading" : "idle"}
                idleIcon={FileCheck2}
                loadingLabel="Signing..."
                onClick={() => void handleAmend()}
                disabled={
                  isOffline ||
                  busy !== null ||
                  !hasReportContent ||
                  hasUnconfirmedOcr
                }
              >
                Sign amended
              </ActionStateButton>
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
