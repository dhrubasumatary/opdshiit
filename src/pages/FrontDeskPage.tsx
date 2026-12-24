import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, usePaginatedQuery, useQuery } from "convex/react";
import { Plus, Search } from "lucide-react";
import { api } from "../../convex/_generated/api";
import type { Doc, Id } from "../../convex/_generated/dataModel";
import {
  DEPARTMENT_LABELS,
  formatGenderShort,
  formatPatientAgeLabel,
  normalizeIndianMobile,
  paiseToRupeesInput,
  rupeesInputToPaise,
  type PaymentModeValue,
} from "../../convex/lib/constants";
import { extractErrorMessage } from "../App";
import { BillReceiptPrint } from "../components/BillReceiptPrint";
import { CollectDueDialog } from "../components/CollectDueDialog";
import { BillLedgerPane } from "../components/front-desk/BillLedgerPane";
import { PatientFinder } from "../components/front-desk/PatientFinder";
import { PatientFormView } from "../components/front-desk/PatientFormView";
import { RecentBillsSection } from "../components/front-desk/RecentBillsSection";
import {
  displayFullName,
  TOP_SIX_CODES,
  type CatalogOption,
  type DraftBillLine,
} from "../components/front-desk/types";
import { useIsOffline } from "../components/OfflineBanner";
import { PatientStrip } from "../components/PatientStrip";
import { Alert, AlertDescription } from "../components/ui/alert";
import { Button } from "../components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "../components/ui/collapsible";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../components/ui/dialog";
import { Input } from "../components/ui/input";
import { Kbd } from "../components/ui/kbd";
import { Label } from "../components/ui/label";
import { StatusDot } from "../components/ui/status-dot";
import { formatPaise } from "../lib/format";
import { createIdempotencyKey } from "../lib/idempotency";
import { cn } from "../lib/utils";

type ViewMode = "desk" | "register" | "edit";

export function FrontDeskPage() {
  const isOffline = useIsOffline();
  const [view, setView] = useState<ViewMode>("desk");
  const [searchTerm, setSearchTerm] = useState("");
  const [highlightIndex, setHighlightIndex] = useState(0);
  const [selectedPatientId, setSelectedPatientId] =
    useState<Id<"patients"> | null>(null);
  const [feedback, setFeedback] = useState<{
    text: string;
    nonce: number;
  } | null>(null);
  const [registerKey, setRegisterKey] = useState<string>(() =>
    createIdempotencyKey()
  );
  const patientSearchRef = useRef<HTMLInputElement>(null);

  const selectedPatient = useQuery(
    api.patients.getById,
    selectedPatientId ? { patientId: selectedPatientId } : "skip"
  );

  const trimmedTerm = searchTerm.trim();
  const isSearching = trimmedTerm.length >= 2;

  const searchResults = useQuery(
    api.patients.search,
    view === "desk" && !selectedPatientId && isSearching
      ? { term: trimmedTerm }
      : "skip"
  );

  const {
    results: recentPatients,
    status: recentStatus,
    loadMore: loadMoreRecent,
  } = usePaginatedQuery(
    api.patients.listRecent,
    view === "desk" && !selectedPatientId && !isSearching ? {} : "skip",
    { initialNumItems: 12 }
  );

  const displayedList = isSearching ? searchResults ?? [] : recentPatients;
  const listLoading = isSearching
    ? searchResults === undefined
    : recentStatus === "LoadingFirstPage";

  useEffect(() => {
    setHighlightIndex(0);
  }, [trimmedTerm, displayedList.length]);

  useEffect(() => {
    function focusPatientSearch() {
      setView("desk");
      setSelectedPatientId(null);
      window.setTimeout(() => patientSearchRef.current?.focus(), 0);
    }
    function handleKeyDown(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        focusPatientSearch();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("opd:focus-search", focusPatientSearch);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("opd:focus-search", focusPatientSearch);
    };
  }, []);

  function flashSaved(text: string) {
    setFeedback({ text, nonce: Date.now() });
  }

  function openPatient(patientId: Id<"patients">, message?: string) {
    setSelectedPatientId(patientId);
    setSearchTerm("");
    setView("desk");
    if (message) {
      flashSaved(message);
    } else {
      setFeedback(null);
    }
  }

  function startRegister() {
    setRegisterKey(createIdempotencyKey());
    setFeedback(null);
    setView("register");
  }

  function changePatient() {
    setSelectedPatientId(null);
    setView("desk");
    setFeedback(null);
    window.setTimeout(() => patientSearchRef.current?.focus(), 0);
  }

  if (view === "register") {
    return (
      <PatientFormView
        mode="register"
        initialPatient={null}
        initialMobileHint={
          /^\d{10}$/.test(normalizeIndianMobile(searchTerm))
            ? normalizeIndianMobile(searchTerm)
            : ""
        }
        idempotencyKey={registerKey}
        isOffline={isOffline}
        onCancel={() => {
          setView("desk");
          window.setTimeout(() => patientSearchRef.current?.focus(), 0);
        }}
        onOpenExisting={(patientId) => openPatient(patientId)}
        onSaved={(patientId, message) => openPatient(patientId, message)}
      />
    );
  }

  if (view === "edit" && selectedPatient) {
    return (
      <PatientFormView
        mode="edit"
        initialPatient={selectedPatient}
        initialMobileHint=""
        idempotencyKey=""
        isOffline={isOffline}
        onCancel={() => {
          setFeedback(null);
          setView("desk");
        }}
        onOpenExisting={(patientId) => openPatient(patientId)}
        onSaved={(patientId, message) => openPatient(patientId, message)}
      />
    );
  }

  if (!selectedPatientId || !selectedPatient) {
    return (
      <PatientFinder
        searchTerm={searchTerm}
        setSearchTerm={setSearchTerm}
        patientSearchRef={patientSearchRef}
        displayedPatients={displayedList}
        isSearchingPatients={isSearching}
        patientsLoading={listLoading}
        recentStatus={recentStatus}
        onLoadMoreRecent={() => loadMoreRecent(12)}
        highlightIndex={highlightIndex}
        setHighlightIndex={setHighlightIndex}
        isOffline={isOffline}
        onOpenPatient={openPatient}
        onStartRegister={startRegister}
      />
    );
  }

  return (
    <FrontDeskPosWorkspace
      patient={selectedPatient}
      isOffline={isOffline}
      feedback={feedback}
      onOpenPatient={openPatient}
      onStartRegister={startRegister}
      onChangePatient={changePatient}
      onEditPatient={() => {
        setFeedback(null);
        setView("edit");
      }}
      onFeedback={flashSaved}
    />
  );
}

function FrontDeskPosWorkspace({
  patient,
  isOffline,
  feedback,
  onOpenPatient,
  onStartRegister,
  onChangePatient,
  onEditPatient,
  onFeedback,
}: {
  patient: Doc<"patients">;
  isOffline: boolean;
  feedback: { text: string; nonce: number } | null;
  onOpenPatient: (id: Id<"patients">, message?: string) => void;
  onStartRegister: () => void;
  onChangePatient: () => void;
  onEditPatient: () => void;
  onFeedback: (text: string) => void;
}) {
  const activeServices = useQuery(api.services.listActive, {});
  const activePackages = useQuery(api.packages.listActive, {});
  const createBill = useMutation(api.bills.create);
  const cancelBill = useMutation(api.bills.cancel);

  const familyMembers = useQuery(api.patients.findByMobile, {
    mobile: patient.mobile,
  });

  const {
    results: recentBills,
    status: recentBillsStatus,
    loadMore: loadMoreBills,
  } = usePaginatedQuery(
    api.bills.listByPatient,
    { patientId: patient._id },
    { initialNumItems: 10 }
  );

  const serviceSearchRef = useRef<HTMLInputElement>(null);
  const [serviceQuery, setServiceQuery] = useState("");
  const [serviceHighlight, setServiceHighlight] = useState(0);
  const [lines, setLines] = useState<DraftBillLine[]>([]);
  const [billKey, setBillKey] = useState<string>(() => createIdempotencyKey());

  const [discountOpen, setDiscountOpen] = useState(false);
  const [discountInput, setDiscountInput] = useState("");
  const [discountCategory, setDiscountCategory] = useState("");
  const [discountApprover, setDiscountApprover] = useState("");

  const [remarksOpen, setRemarksOpen] = useState(false);
  const [remarks, setRemarks] = useState("");
  const [homeCollector, setHomeCollector] = useState("");

  const [paymentMode, setPaymentMode] = useState<PaymentModeValue>("cash");
  const [paymentRef, setPaymentRef] = useState("");
  const [receivedInput, setReceivedInput] = useState("0");
  const [receivedEdited, setReceivedEdited] = useState(false);

  const [hideDiscountOnPrint, setHideDiscountOnPrint] = useState(false);
  const [packagePrintMode, setPackagePrintMode] = useState<
    "summary" | "itemized"
  >("summary");

  const [showAllBills, setShowAllBills] = useState(false);
  const [familyOpen, setFamilyOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [lastSavedBill, setLastSavedBill] = useState<{
    billId: Id<"bills">;
    billNo: string;
    labNo?: string;
  } | null>(null);

  const [printBillId, setPrintBillId] = useState<Id<"bills"> | null>(null);
  const [printHideDiscOverride, setPrintHideDiscOverride] = useState<
    boolean | undefined
  >(undefined);
  const [printModalOpen, setPrintModalOpen] = useState(false);

  const [cancelTarget, setCancelTarget] = useState<Doc<"bills"> | null>(null);
  const [collectDueTarget, setCollectDueTarget] = useState<Doc<"bills"> | null>(
    null
  );
  const [cancelReason, setCancelReason] = useState("");
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);

  const billToPrint = useQuery(
    api.bills.getById,
    printBillId ? { billId: printBillId } : "skip"
  );

  useEffect(() => {
    setLines([]);
    setServiceQuery("");
    setDiscountOpen(false);
    setDiscountInput("");
    setDiscountCategory("");
    setDiscountApprover("");
    setRemarksOpen(false);
    setRemarks("");
    setHomeCollector("");
    setPaymentMode("cash");
    setPaymentRef("");
    setReceivedEdited(false);
    setReceivedInput("0");
    setHideDiscountOnPrint(false);
    setPackagePrintMode("summary");
    setShowAllBills(false);
    setFamilyOpen(false);
    setError(null);
    setLastSavedBill(null);
    setBillKey(createIdempotencyKey());
    window.setTimeout(() => serviceSearchRef.current?.focus(), 0);
  }, [patient._id]);

  useEffect(() => {
    function handleSlash(event: KeyboardEvent) {
      if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName;
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        target?.isContentEditable
      ) {
        return;
      }
      event.preventDefault();
      serviceSearchRef.current?.focus();
    }
    window.addEventListener("keydown", handleSlash);
    return () => window.removeEventListener("keydown", handleSlash);
  }, []);

  const catalogOptions = useMemo<CatalogOption[]>(() => {
    const out: CatalogOption[] = [];
    for (const svc of activeServices ?? []) {
      out.push({
        key: `svc:${svc._id}`,
        kind: "service",
        serviceId: svc._id,
        code: svc.code,
        name: svc.name,
        subtitle: DEPARTMENT_LABELS[svc.department],
        pricePaise: svc.pricePaise,
        searchBlob:
          `${svc.code} ${svc.name} ${svc.alias ?? ""} ${svc.department}`.toLowerCase(),
      });
    }
    for (const pkg of activePackages ?? []) {
      out.push({
        key: `pkg:${pkg._id}`,
        kind: "package",
        packageId: pkg._id,
        code: pkg.code,
        name: pkg.name,
        subtitle: "Package",
        pricePaise: pkg.pricePaise,
        searchBlob:
          `${pkg.code} ${pkg.name} ${pkg.alias ?? ""} package`.toLowerCase(),
      });
    }
    return out;
  }, [activeServices, activePackages]);

  const topSixServices = useMemo<CatalogOption[]>(() => {
    const byCode = new Map<string, CatalogOption>();
    for (const opt of catalogOptions) {
      if (opt.kind === "service") byCode.set(opt.code, opt);
    }
    return TOP_SIX_CODES.map((code) => byCode.get(code)).filter(
      (opt): opt is CatalogOption => opt !== undefined
    );
  }, [catalogOptions]);

  const packageOptions = useMemo(
    () => catalogOptions.filter((opt) => opt.kind === "package"),
    [catalogOptions]
  );

  const serviceMatches = useMemo(() => {
    const q = serviceQuery.trim().toLowerCase();
    if (!q) return [];
    const tokens = q.split(/\s+/).filter(Boolean);
    return catalogOptions
      .filter((opt) => tokens.every((tok) => opt.searchBlob.includes(tok)))
      .slice(0, 8);
  }, [catalogOptions, serviceQuery]);

  useEffect(() => {
    setServiceHighlight(0);
  }, [serviceQuery]);

  const grossPaise = lines.reduce(
    (sum, line) => sum + line.unitPricePaise * line.quantity,
    0
  );
  const parsedDiscountPaise = discountOpen
    ? rupeesInputToPaise(discountInput)
    : 0;
  const discountPaise =
    parsedDiscountPaise !== null && parsedDiscountPaise > 0
      ? parsedDiscountPaise
      : 0;
  const netPaise = Math.max(0, grossPaise - discountPaise);

  useEffect(() => {
    if (!receivedEdited) {
      setReceivedInput(paiseToRupeesInput(netPaise));
    }
  }, [netPaise, receivedEdited]);

  const parsedReceivedPaise = rupeesInputToPaise(receivedInput);
  const receivedPaise = parsedReceivedPaise ?? 0;
  const duePaise = Math.max(0, netPaise - receivedPaise);

  function addCatalogItem(option: CatalogOption) {
    setLines((prev) => {
      const existing = prev.find((l) => l.key === option.key);
      if (existing) {
        return prev.map((l) =>
          l.key === option.key
            ? { ...l, quantity: Math.min(999, l.quantity + 1) }
            : l
        );
      }
      return [
        ...prev,
        {
          key: option.key,
          kind: option.kind,
          serviceId: option.serviceId,
          packageId: option.packageId,
          code: option.code,
          name: option.name,
          unitPricePaise: option.pricePaise,
          quantity: 1,
        },
      ];
    });
    setServiceQuery("");
    setError(null);
    setLastSavedBill(null);
  }

  function setLineQuantity(key: string, nextQty: number) {
    if (nextQty <= 0) {
      setLines((prev) => prev.filter((item) => item.key !== key));
      return;
    }
    const clamped = Math.min(999, nextQty);
    setLines((prev) =>
      prev.map((item) =>
        item.key === key ? { ...item, quantity: clamped } : item
      )
    );
  }

  async function handleSaveAndPrint() {
    if (submitting) return;
    setError(null);

    if (isOffline) {
      setError("Offline — billing is paused until connection returns.");
      return;
    }
    if (lines.length === 0) {
      setError("Add at least one test, consult, or package.");
      serviceSearchRef.current?.focus();
      return;
    }
    if (discountOpen && parsedDiscountPaise === null) {
      setError("Enter a valid discount amount (up to 2 decimal places).");
      return;
    }
    if (discountPaise > grossPaise) {
      setError("Discount cannot exceed total bill amount.");
      return;
    }
    if (discountPaise > 0 && !discountApprover.trim()) {
      setError("Discount approver is required when a discount is applied.");
      return;
    }
    if (parsedReceivedPaise === null) {
      setError("Enter a valid received amount (up to 2 decimal places).");
      return;
    }
    if (receivedPaise > netPaise) {
      setError("Received amount cannot exceed total bill amount.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await createBill({
        patientId: patient._id,
        items: lines.map((line) => ({
          kind: line.kind,
          serviceId: line.serviceId,
          packageId: line.packageId,
          quantity: line.quantity,
        })),
        billDiscountPaise: discountPaise > 0 ? discountPaise : undefined,
        discountCategory:
          discountPaise > 0 && discountCategory.trim()
            ? discountCategory.trim()
            : undefined,
        discountApprover:
          discountPaise > 0 ? discountApprover.trim() : undefined,
        homeCollector: homeCollector.trim() || undefined,
        remarks: remarks.trim() || undefined,
        paymentMode,
        paymentRef:
          paymentMode !== "cash" && paymentRef.trim()
            ? paymentRef.trim()
            : undefined,
        receivedPaise,
        hideDiscountOnPrint,
        packagePrintMode,
        idempotencyKey: billKey,
      });

      setPrintHideDiscOverride(hideDiscountOnPrint);
      setPrintBillId(res.billId);
      setPrintModalOpen(true);
      setLastSavedBill({
        billId: res.billId,
        billNo: res.billNo,
        labNo: res.labNo,
      });

      setLines([]);
      setServiceQuery("");
      setDiscountOpen(false);
      setDiscountInput("");
      setDiscountCategory("");
      setDiscountApprover("");
      setRemarksOpen(false);
      setRemarks("");
      setHomeCollector("");
      setPaymentMode("cash");
      setPaymentRef("");
      setReceivedEdited(false);
      setReceivedInput("0");
      setHideDiscountOnPrint(false);
      setPackagePrintMode("summary");
      setBillKey(createIdempotencyKey());
      onFeedback(
        res.labNo ? `Billed ${res.billNo} · ${res.labNo}` : `Billed ${res.billNo}`
      );
    } catch (err) {
      setError(extractErrorMessage(err, "Could not save bill."));
    } finally {
      setSubmitting(false);
    }
  }

  const shortcutStateRef = useRef({
    handleSaveAndPrint,
    printModalOpen,
    cancelTarget,
    collectDueTarget,
  });
  shortcutStateRef.current = {
    handleSaveAndPrint,
    printModalOpen,
    cancelTarget,
    collectDueTarget,
  };

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      const state = shortcutStateRef.current;
      if (
        (event.ctrlKey || event.metaKey) &&
        event.key === "Enter" &&
        !state.printModalOpen &&
        state.cancelTarget === null &&
        state.collectDueTarget === null
      ) {
        event.preventDefault();
        void state.handleSaveAndPrint();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  async function handleConfirmCancel() {
    if (!cancelTarget) return;
    setCancelError(null);
    if (cancelReason.trim().length < 5) {
      setCancelError("Enter a cancellation reason (at least 5 characters).");
      return;
    }
    setCancelling(true);
    try {
      await cancelBill({
        billId: cancelTarget._id,
        expectedVersion: cancelTarget.version,
        reason: cancelReason.trim(),
      });
      onFeedback(`Cancelled ${cancelTarget.billNo}.`);
      setCancelTarget(null);
      setCancelReason("");
    } catch (err) {
      setCancelError(extractErrorMessage(err, "Could not cancel bill."));
    } finally {
      setCancelling(false);
    }
  }

  function openDirectDueCollection() {
    const firstDue = recentBills.find(
      (b) => b.status === "partial" && b.duePaise > 0
    );
    if (firstDue) {
      setCollectDueTarget(firstDue);
    } else {
      setShowAllBills(true);
    }
  }

  const qtyByKey = new Map(lines.map((l) => [l.key, l.quantity]));
  const otherFamily = (familyMembers ?? []).filter(
    (m) => m._id !== patient._id
  );
  const catalogLoading =
    activeServices === undefined || activePackages === undefined;

  return (
    <div className="grid grid-cols-1 lg:h-full lg:min-h-0 lg:grid-cols-[minmax(0,1fr)_380px] lg:overflow-hidden">
      <div className="flex min-w-0 flex-col bg-card lg:min-h-0 lg:overflow-hidden">
        <PatientStrip
          patient={{
            name: displayFullName(patient),
            ageLabel: formatPatientAgeLabel(patient),
            sex: formatGenderShort(patient.gender),
            uhid: patient.uhid,
            mobile: patient.mobile,
            duesPaise: patient.duesPaise,
          }}
          onDueClick={isOffline ? undefined : openDirectDueCollection}
          actions={
            <>
              <Button variant="ghost" size="sm" onClick={onEditPatient}>
                Edit
              </Button>
              <Button variant="ghost" size="sm" onClick={onChangePatient}>
                Change
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={onStartRegister}
                disabled={isOffline}
              >
                <Plus className="size-3.5" strokeWidth={1.6} />
                New
              </Button>
            </>
          }
        />

        <div className="space-y-6 px-6 py-5 lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
          {feedback && (
            <Alert key={feedback.nonce} variant="success" className="opd-feedback-wash">
              <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
                <span className="inline-flex items-center gap-2">
                  <StatusDot tone="ok" label="" dotOnly />
                  {feedback.text}
                </span>
                {lastSavedBill && (
                  <span className="flex items-center gap-3">
                    <Button
                      type="button"
                      variant="link"
                      size="sm"
                      onClick={() => {
                        setPrintBillId(lastSavedBill.billId);
                        setPrintModalOpen(true);
                      }}
                    >
                      Print receipt
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={onChangePatient}
                    >
                      Next patient
                    </Button>
                  </span>
                )}
              </AlertDescription>
            </Alert>
          )}

          {/* Floating overlay search so typing never pushes Most used / Packages down */}
          <section className="relative">
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                strokeWidth={1.6}
              />
              <Input
                ref={serviceSearchRef}
                type="text"
                value={serviceQuery}
                onChange={(e) => setServiceQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    setServiceQuery("");
                  } else if (e.key === "ArrowDown" && serviceMatches.length > 0) {
                    e.preventDefault();
                    setServiceHighlight((i) =>
                      Math.min(serviceMatches.length - 1, i + 1)
                    );
                  } else if (e.key === "ArrowUp" && serviceMatches.length > 0) {
                    e.preventDefault();
                    setServiceHighlight((i) => Math.max(0, i - 1));
                  } else if (
                    e.key === "Enter" &&
                    serviceMatches[serviceHighlight]
                  ) {
                    e.preventDefault();
                    addCatalogItem(serviceMatches[serviceHighlight]);
                  }
                }}
                placeholder={
                  catalogLoading
                    ? "Loading tests and packages..."
                    : "Search test or package (sugar, thyroid, cbc…)"
                }
                aria-label="Search test or package"
                disabled={isOffline || submitting}
                className="h-10 pr-12 pl-9"
              />
              <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2">
                <Kbd>/</Kbd>
              </span>
            </div>

            {serviceQuery.trim().length > 0 && !catalogLoading && (
              <div className="absolute right-0 left-0 z-30 mt-1.5 max-h-72 divide-y divide-border overflow-y-auto rounded-lg border border-border bg-popover shadow-lg">
                {serviceMatches.length === 0 ? (
                  <div className="px-4 py-3 text-sm text-muted-foreground">
                    {catalogOptions.length === 0
                      ? "No active services yet. Ask an admin to add services."
                      : `No match for "${serviceQuery.trim()}".`}
                  </div>
                ) : (
                  serviceMatches.map((opt, idx) => (
                    <Button
                      key={opt.key}
                      type="button"
                      variant="ghost"
                      onClick={() => addCatalogItem(opt)}
                      className={cn(
                        "flex h-auto w-full items-center justify-between gap-4 rounded-none px-4 py-2.5 text-left font-normal",
                        idx === serviceHighlight && "bg-accent hover:bg-accent"
                      )}
                    >
                      <div className="min-w-0">
                        <span className="font-medium text-foreground">
                          {opt.name}
                        </span>
                        <span className="opd-mono ml-2 text-xs text-muted-foreground">
                          {opt.code}
                        </span>
                        <span className="ml-2 text-xs text-muted-foreground">
                          {opt.subtitle}
                        </span>
                      </div>
                      <span className="shrink-0 font-medium text-foreground tabular-nums">
                        {formatPaise(opt.pricePaise)}
                      </span>
                    </Button>
                  ))
                )}
              </div>
            )}
          </section>

          {topSixServices.length > 0 && (
            <section className="space-y-2.5">
              <h2 className="text-sm font-medium text-secondary-foreground">
                Most used
              </h2>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                {topSixServices.map((opt) => {
                  const qty = qtyByKey.get(opt.key) ?? 0;
                  const active = qty > 0;
                  return (
                    <Button
                      key={opt.key}
                      type="button"
                      variant="outline"
                      disabled={isOffline || submitting}
                      onClick={() => addCatalogItem(opt)}
                      className={cn(
                        "flex h-14 flex-col items-stretch justify-between rounded-lg border-border px-3.5 py-2 text-left font-normal",
                        active && "border-primary bg-accent hover:bg-accent"
                      )}
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <span className="opd-mono text-xs font-medium text-foreground">
                          {opt.code}
                        </span>
                        {active ? (
                          <span className="opd-mono text-xs font-semibold text-primary">
                            ×{qty}
                          </span>
                        ) : (
                          <span className="text-xs text-secondary-foreground tabular-nums">
                            {formatPaise(opt.pricePaise)}
                          </span>
                        )}
                      </div>
                      <span className="truncate text-xs text-secondary-foreground">
                        {opt.name}
                      </span>
                    </Button>
                  );
                })}
              </div>
            </section>
          )}

          {packageOptions.length > 0 && (
            <section className="space-y-2.5">
              <h2 className="text-sm font-medium text-secondary-foreground">
                Packages
              </h2>
              <div className="flex flex-wrap gap-2">
                {packageOptions.map((pkg) => {
                  const qty = qtyByKey.get(pkg.key) ?? 0;
                  const active = qty > 0;
                  return (
                    <Button
                      key={pkg.key}
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={isOffline || submitting}
                      onClick={() => addCatalogItem(pkg)}
                      className={cn(
                        "rounded-full border-border bg-background",
                        active &&
                          "border-primary bg-accent text-primary hover:bg-accent hover:text-primary"
                      )}
                    >
                      <span>{pkg.name}</span>
                      <span className="text-xs text-secondary-foreground tabular-nums">
                        {active ? `×${qty}` : formatPaise(pkg.pricePaise)}
                      </span>
                    </Button>
                  );
                })}
              </div>
            </section>
          )}

          <RecentBillsSection
            recentBills={recentBills}
            recentBillsStatus={recentBillsStatus}
            showAllBills={showAllBills}
            setShowAllBills={setShowAllBills}
            onLoadMoreBills={() => loadMoreBills(10)}
            isOffline={isOffline}
            onPrint={(billId) => {
              setPrintHideDiscOverride(undefined);
              setPrintBillId(billId);
              setPrintModalOpen(true);
            }}
            onCollectDue={(bill) => setCollectDueTarget(bill)}
            onRequestCancel={(bill) => {
              setCancelTarget(bill);
              setCancelReason("");
              setCancelError(null);
            }}
          />

          {otherFamily.length > 0 && (
            <Collapsible
              open={familyOpen}
              onOpenChange={setFamilyOpen}
              className="border-t border-border pt-4"
            >
              <CollapsibleTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  className="flex w-full justify-between px-0 hover:bg-transparent"
                >
                  <span className="text-sm font-medium text-secondary-foreground tabular-nums">
                    Family on {patient.mobile} ({otherFamily.length})
                  </span>
                  <span className="text-xs font-medium text-primary">
                    {familyOpen ? "Hide" : "Show"}
                  </span>
                </Button>
              </CollapsibleTrigger>

              <CollapsibleContent className="mt-2 divide-y divide-border border-y border-border">
                {otherFamily.map((member) => (
                  <Button
                    key={member._id}
                    type="button"
                    variant="ghost"
                    onClick={() => onOpenPatient(member._id)}
                    className="flex h-auto w-full items-center justify-between gap-3 rounded-none px-2 py-2 text-left font-normal"
                  >
                    <div>
                      <span className="font-medium text-foreground">
                        {displayFullName(member)}
                      </span>
                      <span className="ml-2 text-xs text-muted-foreground tabular-nums">
                        {formatPatientAgeLabel(member)} ·{" "}
                        {formatGenderShort(member.gender)}
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="opd-mono text-xs text-muted-foreground">
                        {member.uhid}
                      </span>
                      {member.duesPaise > 0 && (
                        <StatusDot
                          tone="warn"
                          label={`Due ${formatPaise(member.duesPaise)}`}
                        />
                      )}
                    </div>
                  </Button>
                ))}
              </CollapsibleContent>
            </Collapsible>
          )}
        </div>
      </div>

      <BillLedgerPane
        lines={lines}
        setLines={setLines}
        setLineQuantity={setLineQuantity}
        discountOpen={discountOpen}
        setDiscountOpen={setDiscountOpen}
        discountInput={discountInput}
        setDiscountInput={setDiscountInput}
        discountCategory={discountCategory}
        setDiscountCategory={setDiscountCategory}
        discountApprover={discountApprover}
        setDiscountApprover={setDiscountApprover}
        remarksOpen={remarksOpen}
        setRemarksOpen={setRemarksOpen}
        remarks={remarks}
        setRemarks={setRemarks}
        homeCollector={homeCollector}
        setHomeCollector={setHomeCollector}
        hideDiscountOnPrint={hideDiscountOnPrint}
        setHideDiscountOnPrint={setHideDiscountOnPrint}
        packagePrintMode={packagePrintMode}
        setPackagePrintMode={setPackagePrintMode}
        paymentMode={paymentMode}
        setPaymentMode={setPaymentMode}
        paymentRef={paymentRef}
        setPaymentRef={setPaymentRef}
        receivedInput={receivedInput}
        setReceivedInput={setReceivedInput}
        setReceivedEdited={setReceivedEdited}
        netPaise={netPaise}
        duePaise={duePaise}
        error={error}
        submitting={submitting}
        isOffline={isOffline}
        onSaveAndPrint={() => void handleSaveAndPrint()}
      />

      <BillReceiptPrint
        bill={billToPrint ?? null}
        initialHideDiscount={printHideDiscOverride}
        initialPackagePrintMode={packagePrintMode}
        open={printModalOpen && billToPrint !== undefined}
        onOpenChange={setPrintModalOpen}
      />

      <CollectDueDialog
        bill={collectDueTarget}
        isOffline={isOffline}
        onOpenChange={(open) => {
          if (!open) setCollectDueTarget(null);
        }}
        onCollected={onFeedback}
      />

      <Dialog
        open={cancelTarget !== null}
        onOpenChange={(open) => {
          if (!open) {
            setCancelTarget(null);
            setCancelReason("");
            setCancelError(null);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cancel bill?</DialogTitle>
            <DialogDescription>
              {cancelTarget && (
                <>
                  {cancelTarget.billNo} ({formatPaise(cancelTarget.netPaise)})
                  will be marked cancelled and removed from dues. Bills are
                  never deleted.
                </>
              )}
            </DialogDescription>
          </DialogHeader>

          <DialogBody className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="cancel-bill-reason">Reason</Label>
              <Input
                id="cancel-bill-reason"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="At least 5 characters"
                disabled={cancelling}
              />
            </div>

            {cancelError && (
              <Alert variant="destructive">
                <AlertDescription>{cancelError}</AlertDescription>
              </Alert>
            )}
          </DialogBody>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setCancelTarget(null)}
              disabled={cancelling}
            >
              Keep bill
            </Button>
            <Button
              variant="destructive"
              onClick={() => void handleConfirmCancel()}
              disabled={cancelling || isOffline}
            >
              {cancelling ? "Cancelling..." : "Cancel bill"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
