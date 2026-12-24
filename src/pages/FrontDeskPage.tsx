import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, usePaginatedQuery, useQuery } from "convex/react";
import {
  Check,
  Minus,
  Plus,
  Search,
  UserPlus,
  X,
} from "lucide-react";
import { api } from "../../convex/_generated/api";
import type { Doc, Id } from "../../convex/_generated/dataModel";
import {
  DEPARTMENT_LABELS,
  formatGenderShort,
  formatPatientAgeLabel,
  normalizeIndianMobile,
  paiseToRupeesInput,
  parseCompactAge,
  PAYMENT_MODE_LABELS,
  PAYMENT_MODES,
  rupeesInputToPaise,
  type PatientGenderValue,
  type PaymentModeValue,
} from "../../convex/lib/constants";
import { extractErrorMessage } from "../App";
import { BillReceiptPrint } from "../components/BillReceiptPrint";
import { CollectDueDialog } from "../components/CollectDueDialog";
import { useIsOffline } from "../components/OfflineBanner";
import { Button } from "../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../components/ui/dialog";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import { SegmentedControl } from "../components/ui/segmented-control";
import { Keycap, RupeeDisplay, StatusDot } from "../components/ui/status-dot";
import { formatIstDateTime, formatPaise } from "../lib/format";
import { createIdempotencyKey } from "../lib/idempotency";
import { cn } from "../lib/utils";

type ViewMode = "desk" | "register" | "edit";

type DraftBillLine = {
  key: string;
  kind: "service" | "package";
  serviceId?: Id<"services">;
  packageId?: Id<"packages">;
  code: string;
  name: string;
  unitPricePaise: number;
  quantity: number;
};

type CatalogOption = {
  key: string;
  kind: "service" | "package";
  serviceId?: Id<"services">;
  packageId?: Id<"packages">;
  code: string;
  name: string;
  subtitle: string;
  pricePaise: number;
  searchBlob: string;
};

const TOP_SIX_CODES = ["CBC", "RBS", "LFT", "KFT", "THYROID", "USG-ABD"] as const;

function displayFullName(patient: Doc<"patients">): string {
  return patient.title ? `${patient.title} ${patient.fullName}` : patient.fullName;
}

function initialsFor(name: string): string {
  const parts = name
    .replace(/^(Mr\.|Mrs\.|Ms\.|Dr\.)\s+/i, "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "PT";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function FrontDeskPage() {
  const isOffline = useIsOffline();
  const [view, setView] = useState<ViewMode>("desk");
  const [searchTerm, setSearchTerm] = useState("");
  const [highlightIndex, setHighlightIndex] = useState(0);
  const [selectedPatientId, setSelectedPatientId] = useState<Id<"patients"> | null>(
    null
  );
  const [feedback, setFeedback] = useState<{ text: string; nonce: number } | null>(
    null
  );
  const [registerKey, setRegisterKey] = useState<string>(() => createIdempotencyKey());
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
      <div className="px-6 py-8">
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
      </div>
    );
  }

  if (view === "edit" && selectedPatient) {
    return (
      <div className="px-6 py-8">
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
      </div>
    );
  }

  return (
    <FrontDeskPosWorkspace
      patient={selectedPatientId ? selectedPatient : null}
      isOffline={isOffline}
      feedback={feedback}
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
  searchTerm,
  setSearchTerm,
  patientSearchRef,
  displayedPatients,
  isSearchingPatients,
  patientsLoading,
  recentStatus,
  onLoadMoreRecent,
  highlightIndex,
  setHighlightIndex,
  onOpenPatient,
  onStartRegister,
  onChangePatient,
  onEditPatient,
  onFeedback,
}: {
  patient: Doc<"patients"> | null | undefined;
  isOffline: boolean;
  feedback: { text: string; nonce: number } | null;
  searchTerm: string;
  setSearchTerm: (term: string) => void;
  patientSearchRef: React.RefObject<HTMLInputElement | null>;
  displayedPatients: Doc<"patients">[];
  isSearchingPatients: boolean;
  patientsLoading: boolean;
  recentStatus: string;
  onLoadMoreRecent: () => void;
  highlightIndex: number;
  setHighlightIndex: (updater: (i: number) => number) => void;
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

  const familyMembers = useQuery(
    api.patients.findByMobile,
    patient ? { mobile: patient.mobile } : "skip"
  );

  const {
    results: recentBills,
    status: recentBillsStatus,
    loadMore: loadMoreBills,
  } = usePaginatedQuery(
    api.bills.listByPatient,
    patient ? { patientId: patient._id } : "skip",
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
  const [packagePrintMode, setPackagePrintMode] = useState<"summary" | "itemized">(
    "summary"
  );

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

  // Reset bill draft whenever switching patient.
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
    if (patient) {
      window.setTimeout(() => serviceSearchRef.current?.focus(), 0);
    }
  }, [patient?._id]);

  // "/" focuses test/package search when outside inputs.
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
      if (opt.kind === "service") {
        byCode.set(opt.code, opt);
      }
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
          l.key === option.key ? { ...l, quantity: l.quantity + 1 } : l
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

  function toggleCatalogItem(option: CatalogOption) {
    setLines((prev) => {
      const existing = prev.find((l) => l.key === option.key);
      if (existing) {
        return prev.filter((l) => l.key !== option.key);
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
      prev.map((item) => (item.key === key ? { ...item, quantity: clamped } : item))
    );
  }

  async function handleSaveAndPrint() {
    if (!patient || submitting) return;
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

  // Bind Ctrl+Enter once via ref so typing never re-registers the listener.
  const shortcutStateRef = useRef({
    handleSaveAndPrint,
    hasPatient: Boolean(patient),
    printModalOpen,
    cancelTarget,
    collectDueTarget,
  });
  shortcutStateRef.current = {
    handleSaveAndPrint,
    hasPatient: Boolean(patient),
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
        state.hasPatient &&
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

  const lineKeys = new Set(lines.map((l) => l.key));
  const otherFamily = patient
    ? (familyMembers ?? []).filter((m) => m._id !== patient._id)
    : [];
  const catalogLoading =
    activeServices === undefined || activePackages === undefined;
  const visibleBills = showAllBills ? recentBills : recentBills.slice(0, 3);

  return (
    <div className="grid h-full min-h-0 grid-cols-1 lg:grid-cols-[minmax(0,1fr)_380px]">
      {/* Left Workspace Pane */}
      <div className="flex min-w-0 flex-col bg-white">
        {/* Sticky 64px Patient Bar */}
        <div className="sticky top-0 z-10 flex min-h-[64px] items-center justify-between gap-3 border-b border-[#E8E5DF] bg-white px-6 py-2.5">
          {!patient ? (
            <div className="flex w-full items-center gap-2.5">
              <div className="relative flex-1">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[#6B655E]"
                  strokeWidth={1.6}
                />
                <Input
                  ref={patientSearchRef}
                  type="text"
                  autoFocus
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  onKeyDown={(e) => {
                    if (displayedPatients.length === 0) return;
                    if (e.key === "ArrowDown") {
                      e.preventDefault();
                      setHighlightIndex((i) =>
                        Math.min(displayedPatients.length - 1, i + 1)
                      );
                    } else if (e.key === "ArrowUp") {
                      e.preventDefault();
                      setHighlightIndex((i) => Math.max(0, i - 1));
                    } else if (
                      e.key === "Enter" &&
                      displayedPatients[highlightIndex]
                    ) {
                      e.preventDefault();
                      onOpenPatient(displayedPatients[highlightIndex]._id);
                    }
                  }}
                  placeholder="Find patient by mobile, name, or UHID"
                  aria-label="Search patient by mobile, name, or UHID"
                  className="h-[40px] pl-9"
                />
              </div>
              <Button
                variant="outline"
                onClick={onStartRegister}
                disabled={isOffline}
              >
                <UserPlus className="size-4" strokeWidth={1.6} />
                New patient
              </Button>
            </div>
          ) : (
            <>
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[#EDF4F3] text-[12px] font-semibold text-[#1F5C58]">
                  {initialsFor(displayFullName(patient))}
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate text-[15px] leading-5 font-semibold text-[#1C1917]">
                      {displayFullName(patient)}
                    </span>
                    {patient.duesPaise > 0 && (
                      <button
                        type="button"
                        disabled={isOffline}
                        onClick={openDirectDueCollection}
                        className="inline-flex items-center gap-1.5 rounded-[5px] border border-[#EAD6B4] bg-[#FAF3E6] px-2 py-0.5 tabular-nums text-[12px] font-medium text-[#7C4A03] transition-colors duration-[130ms] hover:bg-[#F3E7CF] cursor-pointer disabled:opacity-50"
                      >
                        <span className="size-[6px] rounded-full bg-[#7C4A03]" />
                        Due {formatPaise(patient.duesPaise)}
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 text-[12px] leading-4 text-[#57534E]">
                    <span className="tabular-nums">
                      {formatPatientAgeLabel(patient)} ·{" "}
                      {formatGenderShort(patient.gender)}
                    </span>
                    <span className="text-[#CFCBC3]">·</span>
                    <span className="opd-mono text-[11px] whitespace-nowrap">
                      {patient.uhid}
                    </span>
                    <span className="text-[#CFCBC3]">·</span>
                    <span className="tabular-nums whitespace-nowrap">
                      {patient.mobile}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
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
              </div>
            </>
          )}
        </div>

        {/* Left Main Content */}
        <div className="flex-1 overflow-y-auto px-6 py-6 space-y-7">
          {feedback && (
            <div
              key={feedback.nonce}
              role="status"
              className="opd-feedback-wash flex flex-wrap items-center justify-between gap-3 rounded-[7px] border border-[#E8E5DF] bg-[#FAF9F6] px-4 py-2.5 text-[13px] text-[#1C1917]"
            >
              <span className="inline-flex items-center gap-2">
                <span className="size-[6px] rounded-full bg-[#275A44]" />
                {feedback.text}
              </span>
              {lastSavedBill && (
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setPrintBillId(lastSavedBill.billId);
                      setPrintModalOpen(true);
                    }}
                    className="font-medium text-[#1F5C58] hover:underline cursor-pointer"
                  >
                    Print receipt
                  </button>
                  <button
                    type="button"
                    onClick={onChangePatient}
                    className="font-medium text-[#57534E] hover:text-[#1C1917] cursor-pointer"
                  >
                    Next patient
                  </button>
                </div>
              )}
            </div>
          )}

          {/* No patient picked: clean hairline patient list */}
          {!patient && (
            <section className="space-y-2">
              <div className="flex items-center justify-between">
                <h2 className="text-[12px] font-medium tracking-wide text-[#57534E] uppercase">
                  {isSearchingPatients ? "Search results" : "Recent patients"}
                </h2>
                {displayedPatients.length > 0 && (
                  <span className="text-[12px] text-[#6B655E]">
                    Click or press Enter to open
                  </span>
                )}
              </div>

              <div className="divide-y divide-[#E8E5DF] border-y border-[#E8E5DF]">
                {patientsLoading ? (
                  <div className="space-y-3 py-4" aria-busy="true">
                    <div className="opd-skel h-7 w-full" />
                    <div className="opd-skel h-7 w-full" />
                    <div className="opd-skel h-7 w-full" />
                  </div>
                ) : displayedPatients.length === 0 ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 py-8 text-[14px] text-[#6B655E]">
                    <span>
                      {isSearchingPatients
                        ? `No matching patients for "${searchTerm.trim()}".`
                        : "No patients registered yet."}
                    </span>
                    <Button
                      variant="link"
                      disabled={isOffline}
                      onClick={onStartRegister}
                    >
                      Register new patient
                    </Button>
                  </div>
                ) : (
                  displayedPatients.map((pt, index) => (
                    <button
                      key={pt._id}
                      type="button"
                      onClick={() => onOpenPatient(pt._id)}
                      className={cn(
                        "flex w-full items-center justify-between gap-4 px-3 py-3 text-left transition-colors duration-[120ms] cursor-pointer",
                        index === highlightIndex
                          ? "bg-[#EDF4F3]"
                          : "bg-white hover:bg-[#F5F3EF]"
                      )}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-[#F2F0EC] text-[11px] font-semibold text-[#57534E]">
                          {initialsFor(displayFullName(pt))}
                        </div>
                        <div className="min-w-0">
                          <div className="truncate text-[14px] font-medium text-[#1C1917]">
                            {displayFullName(pt)}
                          </div>
                          <div className="tabular-nums text-[12px] text-[#6B655E]">
                            {formatPatientAgeLabel(pt)} ·{" "}
                            {formatGenderShort(pt.gender)} · {pt.mobile}
                          </div>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-3 text-[12px]">
                        <span className="opd-mono text-[11px] text-[#57534E] whitespace-nowrap">
                          {pt.uhid}
                        </span>
                        {pt.duesPaise > 0 && (
                          <span className="inline-flex items-center gap-1 font-medium tabular-nums text-[#7C4A03] whitespace-nowrap">
                            <span className="size-[6px] rounded-full bg-[#7C4A03]" />
                            Due {formatPaise(pt.duesPaise)}
                          </span>
                        )}
                      </div>
                    </button>
                  ))
                )}
              </div>

              {!isSearchingPatients && recentStatus === "CanLoadMore" && (
                <div className="pt-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={onLoadMoreRecent}
                  >
                    Load more
                  </Button>
                </div>
              )}
            </section>
          )}

          {/* Patient picked (or catalog quick-browse): Test search + 3x2 grid + Packages */}
          {patient && (
            <>
              <section className="space-y-3">
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[#6B655E]"
                    strokeWidth={1.6}
                  />
                  <Input
                    ref={serviceSearchRef}
                    type="text"
                    value={serviceQuery}
                    onChange={(e) => setServiceQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "ArrowDown" && serviceMatches.length > 0) {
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
                    className="h-[40px] pl-9 pr-12"
                  />
                  <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2">
                    <Keycap className="h-[18px] text-[10px]">/</Keycap>
                  </span>
                </div>

                {serviceQuery.trim().length > 0 && !catalogLoading && (
                  <div className="overflow-hidden rounded-[8px] border border-[#E8E5DF] bg-white divide-y divide-[#E8E5DF]">
                    {serviceMatches.length === 0 ? (
                      <div className="px-4 py-3 text-[13px] text-[#6B655E]">
                        {catalogOptions.length === 0
                          ? "No active services yet. Ask an admin to add services."
                          : `No match for "${serviceQuery.trim()}".`}
                      </div>
                    ) : (
                      serviceMatches.map((opt, idx) => (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() => addCatalogItem(opt)}
                          className={cn(
                            "flex w-full items-center justify-between gap-4 px-4 py-2.5 text-left text-[13px] transition-colors duration-[120ms] cursor-pointer",
                            idx === serviceHighlight
                              ? "bg-[#EDF4F3]"
                              : "bg-white hover:bg-[#F5F3EF]"
                          )}
                        >
                          <div className="min-w-0">
                            <span className="font-medium text-[#1C1917]">
                              {opt.name}
                            </span>
                            <span className="opd-mono ml-2 text-[11px] text-[#6B655E]">
                              {opt.code}
                            </span>
                            <span className="ml-2 text-[12px] text-[#6B655E]">
                              {opt.subtitle}
                            </span>
                          </div>
                          <span className="shrink-0 tabular-nums font-medium text-[#1C1917]">
                            {formatPaise(opt.pricePaise)}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </section>

              {/* Top-6 Most-Used 3x2 Quick-Pick Grid */}
              {topSixServices.length > 0 && (
                <section className="space-y-2.5">
                  <h2 className="text-[12px] font-medium tracking-wide text-[#57534E] uppercase">
                    Most used
                  </h2>
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                    {topSixServices.map((opt) => {
                      const active = lineKeys.has(opt.key);
                      return (
                        <button
                          key={opt.key}
                          type="button"
                          disabled={isOffline || submitting}
                          onClick={() => toggleCatalogItem(opt)}
                          className={cn(
                            "flex h-[56px] flex-col justify-between rounded-[8px] border px-3.5 py-2 text-left transition-all duration-[130ms] ease-[cubic-bezier(0.2,0,0,1)] cursor-pointer disabled:opacity-50",
                            active
                              ? "border-[#1F5C58] bg-[#EDF4F3]"
                              : "border-[#E8E5DF] bg-white hover:border-[#CFCBC3] hover:bg-[#F8F7F4]"
                          )}
                        >
                          <div className="flex w-full items-center justify-between gap-2">
                            <span className="opd-mono text-[12px] font-medium text-[#1C1917]">
                              {opt.code}
                            </span>
                            {active ? (
                              <Check
                                className="size-3.5 text-[#1F5C58]"
                                strokeWidth={2}
                              />
                            ) : (
                              <span className="tabular-nums text-[12px] text-[#57534E]">
                                {formatPaise(opt.pricePaise)}
                              </span>
                            )}
                          </div>
                          <span className="truncate text-[12px] text-[#57534E]">
                            {opt.name}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Horizontal Package Chips */}
              {packageOptions.length > 0 && (
                <section className="space-y-2.5">
                  <h2 className="text-[12px] font-medium tracking-wide text-[#57534E] uppercase">
                    Packages
                  </h2>
                  <div className="flex flex-wrap gap-2">
                    {packageOptions.map((pkg) => {
                      const active = lineKeys.has(pkg.key);
                      return (
                        <button
                          key={pkg.key}
                          type="button"
                          disabled={isOffline || submitting}
                          onClick={() => toggleCatalogItem(pkg)}
                          className={cn(
                            "inline-flex items-center gap-2 rounded-[999px] border px-3.5 py-1.5 text-[13px] transition-colors duration-[130ms] cursor-pointer disabled:opacity-50",
                            active
                              ? "border-[#1F5C58] bg-[#EDF4F3] font-medium text-[#1F5C58]"
                              : "border-[#E8E5DF] bg-[#F8F7F4] text-[#1C1917] hover:border-[#CFCBC3] hover:bg-[#F2F0EC]"
                          )}
                        >
                          <span>{pkg.name}</span>
                          <span className="tabular-nums text-[12px] text-[#57534E]">
                            {formatPaise(pkg.pricePaise)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Compact inline Recent Bills strip */}
              <section className="space-y-2 border-t border-[#E8E5DF] pt-5">
                <div className="flex items-center justify-between">
                  <h2 className="text-[12px] font-medium tracking-wide text-[#57534E] uppercase tabular-nums">
                    Recent bills ({recentBills.length}
                    {recentBillsStatus === "CanLoadMore" ? "+" : ""})
                  </h2>
                  {recentBills.length > 3 && (
                    <button
                      type="button"
                      onClick={() => setShowAllBills((v) => !v)}
                      className="text-[12px] font-medium text-[#1F5C58] hover:underline cursor-pointer"
                    >
                      {showAllBills ? "Show fewer" : "View all"}
                    </button>
                  )}
                </div>

                {recentBillsStatus === "LoadingFirstPage" ? (
                  <div className="opd-skel h-12 w-full" />
                ) : recentBills.length === 0 ? (
                  <p className="py-2 text-[13px] text-[#6B655E]">
                    No previous bills for this patient.
                  </p>
                ) : (
                  <div className="divide-y divide-[#E8E5DF] border-y border-[#E8E5DF]">
                    {visibleBills.map((bill) => (
                      <div
                        key={bill._id}
                        className="flex items-center justify-between gap-4 py-2.5 text-[13px]"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                            <span className="opd-mono text-[12px] font-medium text-[#1C1917] whitespace-nowrap">
                              {bill.billNo}
                            </span>
                            <span className="tabular-nums font-medium text-[#1C1917] whitespace-nowrap">
                              {formatPaise(bill.netPaise)}
                            </span>
                            {bill.status === "cancelled" ? (
                              <StatusDot tone="crit" label="Cancelled" />
                            ) : bill.status === "partial" ? (
                              <StatusDot
                                tone="warn"
                                label={`Due ${formatPaise(bill.duePaise)}`}
                              />
                            ) : (
                              <StatusDot tone="ok" label="Paid" />
                            )}
                          </div>
                          <div className="tabular-nums text-[12px] text-[#6B655E] whitespace-nowrap">
                            {formatIstDateTime(bill.createdAt)}
                            {bill.labNo ? ` · ${bill.labNo}` : ""}
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-3 text-[12px] whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => {
                              setPrintHideDiscOverride(false);
                              setPrintBillId(bill._id);
                              setPrintModalOpen(true);
                            }}
                            className="font-medium text-[#1F5C58] hover:underline cursor-pointer"
                          >
                            Print
                          </button>
                          {bill.status === "partial" && bill.duePaise > 0 && (
                            <button
                              type="button"
                              disabled={isOffline}
                              onClick={() => setCollectDueTarget(bill)}
                              className="font-medium text-[#7C4A03] hover:underline cursor-pointer disabled:opacity-50"
                            >
                              Collect due
                            </button>
                          )}
                          {bill.status !== "cancelled" && (
                            <button
                              type="button"
                              disabled={isOffline}
                              onClick={() => {
                                setCancelTarget(bill);
                                setCancelReason("");
                                setCancelError(null);
                              }}
                              className="text-[#6B655E] hover:text-[#8E2420] cursor-pointer disabled:opacity-50"
                            >
                              Cancel
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {showAllBills && recentBillsStatus === "CanLoadMore" && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => loadMoreBills(10)}
                  >
                    Load more bills
                  </Button>
                )}
              </section>

              {/* Shared-phone family switcher */}
              {otherFamily.length > 0 && (
                <section className="border-t border-[#E8E5DF] pt-4">
                  <button
                    type="button"
                    aria-expanded={familyOpen}
                    onClick={() => setFamilyOpen((v) => !v)}
                    className="flex w-full items-center justify-between text-[13px] font-medium text-[#57534E] hover:text-[#1C1917] cursor-pointer"
                  >
                    <span className="tabular-nums">
                      Family on {patient.mobile} ({otherFamily.length})
                    </span>
                    <span className="text-[#1F5C58]">
                      {familyOpen ? "Hide" : "Show"}
                    </span>
                  </button>

                  {familyOpen && (
                    <div className="mt-2 divide-y divide-[#E8E5DF] border-y border-[#E8E5DF]">
                      {otherFamily.map((member) => (
                        <button
                          key={member._id}
                          type="button"
                          onClick={() => onOpenPatient(member._id)}
                          className="flex w-full items-center justify-between gap-3 py-2 text-left text-[13px] hover:bg-[#F5F3EF] cursor-pointer"
                        >
                          <div>
                            <span className="font-medium text-[#1C1917]">
                              {displayFullName(member)}
                            </span>
                            <span className="ml-2 text-[#6B655E]">
                              {formatPatientAgeLabel(member)} ·{" "}
                              {formatGenderShort(member.gender)}
                            </span>
                          </div>
                          <div className="flex items-center gap-3">
                            <span className="opd-mono text-[11px] text-[#6B655E]">
                              {member.uhid}
                            </span>
                            {member.duesPaise > 0 && (
                              <span className="tabular-nums text-[12px] font-medium text-[#7C4A03]">
                                Due {formatPaise(member.duesPaise)}
                              </span>
                            )}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </section>
              )}
            </>
          )}
        </div>
      </div>

      {/* Right 380px Sticky Bill Ledger */}
      <aside className="flex flex-col border-t border-[#E8E5DF] bg-[#FCFBFA] lg:border-t-0 lg:border-l">
        <div className="flex h-[64px] shrink-0 items-center justify-between border-b border-[#E8E5DF] px-5">
          <div>
            <h2 className="text-[14px] font-semibold text-[#1C1917]">
              Bill ledger
            </h2>
            <p className="text-[12px] text-[#6B655E] tabular-nums">
              {lines.length} item{lines.length === 1 ? "" : "s"}
            </p>
          </div>
          {lines.length > 0 && (
            <button
              type="button"
              onClick={() => setLines([])}
              className="text-[12px] font-medium text-[#6B655E] hover:text-[#1C1917] cursor-pointer"
            >
              Clear
            </button>
          )}
        </div>

        {/* Itemized Lines */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {!patient ? (
            <p className="py-6 text-[13px] text-[#6B655E]">
              Select or register a patient on the left to start a bill.
            </p>
          ) : lines.length === 0 ? (
            <p className="py-6 text-[13px] text-[#6B655E]">
              Click a quick-pick tile or search a test to add lines.
            </p>
          ) : (
            <div className="divide-y divide-[#E8E5DF]">
              {lines.map((line) => (
                <div key={line.key} className="space-y-1.5 py-3 first:pt-0">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate text-[13px] font-medium text-[#1C1917]">
                        {line.name}
                      </div>
                      <div className="opd-mono text-[11px] text-[#6B655E]">
                        {line.code}
                        {line.kind === "package" ? " · PKG" : ""}
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-label={`Remove ${line.name}`}
                      disabled={submitting || isOffline}
                      onClick={() => setLineQuantity(line.key, 0)}
                      className="rounded-[4px] p-0.5 text-[#6B655E] hover:bg-[#EAE7E1] hover:text-[#8E2420] cursor-pointer"
                    >
                      <X className="size-3.5" strokeWidth={1.6} />
                    </button>
                  </div>

                  <div className="flex items-center justify-between">
                    <div className="inline-flex items-center rounded-[6px] border border-[#E8E5DF] bg-white">
                      <button
                        type="button"
                        aria-label={`Decrease quantity for ${line.name}`}
                        disabled={submitting || isOffline}
                        onClick={() => setLineQuantity(line.key, line.quantity - 1)}
                        className="flex h-6 w-6 items-center justify-center text-[#57534E] hover:bg-[#F2F0EC] cursor-pointer"
                      >
                        <Minus className="size-3" strokeWidth={1.6} />
                      </button>
                      <span className="w-7 text-center tabular-nums text-[12px] font-medium text-[#1C1917]">
                        {line.quantity}
                      </span>
                      <button
                        type="button"
                        aria-label={`Increase quantity for ${line.name}`}
                        disabled={submitting || isOffline}
                        onClick={() => setLineQuantity(line.key, line.quantity + 1)}
                        className="flex h-6 w-6 items-center justify-center text-[#57534E] hover:bg-[#F2F0EC] cursor-pointer"
                      >
                        <Plus className="size-3" strokeWidth={1.6} />
                      </button>
                    </div>
                    <span className="tabular-nums text-[13px] font-medium text-[#1C1917]">
                      {formatPaise(line.unitPricePaise * line.quantity)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Progressive Disclosure Controls */}
          {patient && (
            <div className="mt-4 space-y-3 border-t border-[#E8E5DF] pt-4">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12px]">
                <button
                  type="button"
                  onClick={() => setDiscountOpen((v) => !v)}
                  className="font-medium text-[#1F5C58] hover:underline cursor-pointer"
                >
                  {discountOpen ? "− Hide discount" : "+ Add discount"}
                </button>
                <button
                  type="button"
                  onClick={() => setRemarksOpen((v) => !v)}
                  className="font-medium text-[#1F5C58] hover:underline cursor-pointer"
                >
                  {remarksOpen ? "− Hide note" : "+ Note / home collection"}
                </button>
              </div>

              {discountOpen && (
                <div className="space-y-2.5 rounded-[7px] border border-[#E8E5DF] bg-white p-3">
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <Label htmlFor="bill-discount">Discount (₹)</Label>
                      <Input
                        id="bill-discount"
                        type="text"
                        inputMode="decimal"
                        value={discountInput}
                        onChange={(e) => setDiscountInput(e.target.value)}
                        placeholder="0"
                        className="h-8 text-right tabular-nums text-[13px]"
                        disabled={submitting || isOffline}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="bill-discount-cat">Category</Label>
                      <Input
                        id="bill-discount-cat"
                        value={discountCategory}
                        onChange={(e) => setDiscountCategory(e.target.value)}
                        placeholder="Senior / Staff"
                        className="h-8 text-[13px]"
                        disabled={submitting || isOffline}
                      />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="bill-discount-approver">Approver</Label>
                    <Input
                      id="bill-discount-approver"
                      value={discountApprover}
                      onChange={(e) => setDiscountApprover(e.target.value)}
                      placeholder="Required if discounted"
                      className="h-8 text-[13px]"
                      disabled={submitting || isOffline}
                    />
                  </div>
                </div>
              )}

              {remarksOpen && (
                <div className="space-y-2.5 rounded-[7px] border border-[#E8E5DF] bg-white p-3">
                  <div className="space-y-1">
                    <Label htmlFor="bill-collector">Home collector</Label>
                    <Input
                      id="bill-collector"
                      value={homeCollector}
                      onChange={(e) => setHomeCollector(e.target.value)}
                      className="h-8 text-[13px]"
                      disabled={submitting || isOffline}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="bill-remarks">Remarks</Label>
                    <Input
                      id="bill-remarks"
                      value={remarks}
                      onChange={(e) => setRemarks(e.target.value)}
                      className="h-8 text-[13px]"
                      disabled={submitting || isOffline}
                    />
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <label className="inline-flex items-center gap-2 text-[12px] text-[#57534E] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={hideDiscountOnPrint}
                    onChange={(e) => setHideDiscountOnPrint(e.target.checked)}
                    disabled={submitting || isOffline}
                    className="size-3.5 accent-[#1F5C58]"
                  />
                  Hide discount on print
                </label>

                {lines.some((l) => l.kind === "package") && (
                  <SegmentedControl
                    ariaLabel="Package print mode"
                    size="sm"
                    value={packagePrintMode}
                    onChange={setPackagePrintMode}
                    disabled={submitting || isOffline}
                    options={[
                      { value: "summary", label: "Summary" },
                      { value: "itemized", label: "Itemized" },
                    ]}
                  />
                )}
              </div>
            </div>
          )}
        </div>

        {/* Sticky Payment + Total Footer */}
        <div className="shrink-0 space-y-3.5 border-t border-[#E8E5DF] bg-white px-5 py-4">
          <div className="space-y-1.5">
            <Label>Payment mode</Label>
            <SegmentedControl
              ariaLabel="Payment mode"
              size="sm"
              fullWidth
              value={paymentMode}
              onChange={setPaymentMode}
              disabled={!patient || submitting || isOffline}
              options={PAYMENT_MODES.map((mode) => ({
                value: mode,
                label: PAYMENT_MODE_LABELS[mode],
              }))}
            />
          </div>

          <div className="flex items-end gap-2">
            <div className="flex-1 space-y-1">
              <Label htmlFor="bill-received">Received (₹)</Label>
              <Input
                id="bill-received"
                type="text"
                inputMode="decimal"
                value={receivedInput}
                onChange={(e) => {
                  setReceivedEdited(true);
                  setReceivedInput(e.target.value);
                }}
                className="h-9 text-right tabular-nums"
                disabled={!patient || submitting || isOffline}
              />
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-9"
              disabled={!patient || submitting || isOffline || netPaise === 0}
              onClick={() => {
                setReceivedEdited(false);
                setReceivedInput(paiseToRupeesInput(netPaise));
              }}
            >
              Full
            </Button>
          </div>

          {paymentMode !== "cash" && (
            <Input
              id="bill-pay-ref"
              value={paymentRef}
              onChange={(e) => setPaymentRef(e.target.value)}
              placeholder="UPI ref / transaction ID"
              aria-label="Payment reference"
              className="h-8 tabular-nums text-[13px]"
              disabled={!patient || submitting || isOffline}
            />
          )}

          <div className="flex items-end justify-between border-t border-[#E8E5DF] pt-3">
            <div>
              <div className="text-[12px] text-[#6B655E]">Net payable</div>
              {duePaise > 0 && (
                <div className="tabular-nums text-[12px] font-medium text-[#7C4A03]">
                  Due {formatPaise(duePaise)}
                </div>
              )}
            </div>
            <RupeeDisplay paise={netPaise} size="lg" />
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-[6px] border border-[#E8C5C3] bg-[#FAEDEC] px-3 py-2 text-[13px] text-[#8E2420]"
            >
              {error}
            </div>
          )}

          <Button
            size="lg"
            className="w-full justify-between px-4"
            onClick={() => void handleSaveAndPrint()}
            disabled={!patient || submitting || isOffline || lines.length === 0}
          >
            <span>{submitting ? "Saving..." : "Create bill & print"}</span>
            <Keycap className="h-[20px] border-white/25 bg-white/10 text-[10px] text-white">
              Ctrl+↵
            </Keycap>
          </Button>
        </div>
      </aside>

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
                  {cancelTarget.billNo} ({formatPaise(cancelTarget.netPaise)}) will be
                  marked cancelled and removed from dues. Bills are never deleted.
                </>
              )}
            </DialogDescription>
          </DialogHeader>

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
            <div
              role="alert"
              className="rounded-[6px] border border-[#E8C5C3] bg-[#FAEDEC] px-3 py-2 text-[13px] text-[#8E2420]"
            >
              {cancelError}
            </div>
          )}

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

function PatientFormView({
  mode,
  initialPatient,
  initialMobileHint,
  idempotencyKey,
  isOffline,
  onCancel,
  onOpenExisting,
  onSaved,
}: {
  mode: "register" | "edit";
  initialPatient: Doc<"patients"> | null;
  initialMobileHint: string;
  idempotencyKey: string;
  isOffline: boolean;
  onCancel: () => void;
  onOpenExisting: (id: Id<"patients">) => void;
  onSaved: (id: Id<"patients">, message: string) => void;
}) {
  const createPatient = useMutation(api.patients.create);
  const updatePatient = useMutation(api.patients.update);

  const [fullName, setFullName] = useState(initialPatient?.fullName ?? "");
  const [mobile, setMobile] = useState(
    initialPatient?.mobile ?? initialMobileHint
  );
  const [gender, setGender] = useState<PatientGenderValue>(
    initialPatient?.gender ?? "male"
  );
  const [ageInput, setAgeInput] = useState(
    initialPatient ? formatPatientAgeLabel(initialPatient) : ""
  );

  const [moreOpen, setMoreOpen] = useState(false);
  const [title, setTitle] = useState(initialPatient?.title ?? "");
  const [secondMobile, setSecondMobile] = useState(
    initialPatient?.secondMobile ?? ""
  );
  const [dob, setDob] = useState(initialPatient?.dob ?? "");
  const [ageMonths, setAgeMonths] = useState(
    initialPatient?.ageMonths !== undefined ? String(initialPatient.ageMonths) : ""
  );
  const [ageDays, setAgeDays] = useState(
    initialPatient?.ageDays !== undefined ? String(initialPatient.ageDays) : ""
  );
  const [category, setCategory] = useState(initialPatient?.category ?? "GENERAL");
  const [doctor, setDoctor] = useState(initialPatient?.doctor ?? "");
  const [referredBy, setReferredBy] = useState(
    initialPatient?.referredBy ?? "SELF"
  );
  const [address, setAddress] = useState(initialPatient?.address ?? "");
  const [cityDistrict, setCityDistrict] = useState(
    initialPatient?.cityDistrict ?? ""
  );
  const [stateName, setStateName] = useState(initialPatient?.state ?? "ASSAM");
  const [pinCode, setPinCode] = useState(initialPatient?.pinCode ?? "");
  const [nextOfKin, setNextOfKin] = useState(initialPatient?.nextOfKin ?? "");
  const [relation, setRelation] = useState(initialPatient?.relation ?? "");

  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const normalizedMobile = normalizeIndianMobile(mobile);
  const sharedFamily = useQuery(
    api.patients.findByMobile,
    mode === "register" && /^\d{10}$/.test(normalizedMobile)
      ? { mobile: normalizedMobile }
      : "skip"
  );

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (isOffline) {
      setError("Offline — cannot save patient until connection returns.");
      return;
    }
    if (fullName.trim().length < 2) {
      setError("Enter the patient's full name.");
      return;
    }
    if (!/^\d{10}$/.test(normalizedMobile)) {
      setError("Enter a valid 10-digit mobile number.");
      return;
    }
    const parsedAge = parseCompactAge(ageInput);
    if (parsedAge === null) {
      setError("Enter a valid age (e.g. 34, 34Y, 6M, or 12D).");
      return;
    }

    const monthsOverride = ageMonths.trim() ? Number(ageMonths) : undefined;
    const daysOverride = ageDays.trim() ? Number(ageDays) : undefined;

    const payload = {
      title: title.trim() || undefined,
      fullName: fullName.trim(),
      mobile: normalizedMobile,
      secondMobile: secondMobile.trim() || undefined,
      dob: dob.trim() || undefined,
      ageYears: parsedAge.ageYears,
      ageMonths: parsedAge.ageMonths ?? monthsOverride,
      ageDays: parsedAge.ageDays ?? daysOverride,
      gender,
      category: category.trim() || undefined,
      doctor: doctor.trim() || undefined,
      referredBy: referredBy.trim() || undefined,
      address: address.trim() || undefined,
      cityDistrict: cityDistrict.trim() || undefined,
      state: stateName.trim() || undefined,
      pinCode: pinCode.trim() || undefined,
      nextOfKin: nextOfKin.trim() || undefined,
      relation: relation.trim() || undefined,
    };

    setSubmitting(true);
    try {
      if (mode === "register") {
        const res = await createPatient({
          ...payload,
          idempotencyKey,
        });
        onSaved(res.patientId, `Registered ${res.uhid}.`);
      } else if (initialPatient) {
        await updatePatient({
          patientId: initialPatient._id,
          expectedVersion: initialPatient.version,
          ...payload,
        });
        onSaved(initialPatient._id, "Patient saved.");
      }
    } catch (err) {
      setError(extractErrorMessage(err, "Could not save patient."));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-[540px]">
      <div className="mb-5 flex items-center justify-between border-b border-[#E8E5DF] pb-3">
        <h1 className="text-[20px] leading-[28px] font-semibold text-[#1C1917]">
          {mode === "register" ? "New patient" : "Edit patient"}
        </h1>
        <Button variant="ghost" size="sm" onClick={onCancel} disabled={submitting}>
          Back
        </Button>
      </div>

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="pt-name">Name</Label>
          <Input
            id="pt-name"
            type="text"
            autoFocus
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Full name"
            disabled={submitting || isOffline}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="pt-mobile">Mobile</Label>
          <Input
            id="pt-mobile"
            type="tel"
            value={mobile}
            onChange={(e) => setMobile(e.target.value)}
            placeholder="10-digit mobile"
            className="tabular-nums"
            disabled={submitting || isOffline}
          />
        </div>

        {mode === "register" && sharedFamily && sharedFamily.length > 0 && (
          <div className="rounded-[6px] border border-[#EAD6B4] bg-[#FAF3E6] p-3 text-[13px] text-[#7C4A03]">
            <div className="mb-1.5 font-medium">
              Already registered on this mobile ({sharedFamily.length})
            </div>
            <div className="space-y-1">
              {sharedFamily.map((member) => (
                <div
                  key={member._id}
                  className="flex items-center justify-between gap-2"
                >
                  <span className="tabular-nums text-[#1C1917]">
                    {displayFullName(member)} ({formatPatientAgeLabel(member)} ·{" "}
                    {formatGenderShort(member.gender)})
                  </span>
                  <button
                    type="button"
                    onClick={() => onOpenExisting(member._id)}
                    className="font-medium text-[#1F5C58] hover:underline cursor-pointer"
                  >
                    Open
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>Gender</Label>
            <SegmentedControl
              ariaLabel="Gender"
              fullWidth
              value={gender}
              onChange={setGender}
              disabled={submitting || isOffline}
              options={[
                { value: "male", label: "M" },
                { value: "female", label: "F" },
                { value: "other", label: "Other" },
              ]}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="pt-age">Age</Label>
            <Input
              id="pt-age"
              type="text"
              value={ageInput}
              onChange={(e) => setAgeInput(e.target.value)}
              placeholder="e.g. 34Y"
              className="tabular-nums"
              disabled={submitting || isOffline}
            />
          </div>
        </div>

        <div className="border-t border-[#E8E5DF] pt-3">
          <button
            type="button"
            onClick={() => setMoreOpen((open) => !open)}
            className="text-[13px] font-medium text-[#1F5C58] hover:underline cursor-pointer"
          >
            {moreOpen ? "− Hide more details" : "+ More details"}
          </button>

          {moreOpen && (
            <div className="grid grid-cols-2 gap-4 pt-4">
              <div className="space-y-1.5">
                <Label htmlFor="pt-title">Title</Label>
                <Input
                  id="pt-title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Mr. / Mrs. / Ms."
                  disabled={submitting || isOffline}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="pt-second-mobile">Second mobile</Label>
                <Input
                  id="pt-second-mobile"
                  type="tel"
                  value={secondMobile}
                  onChange={(e) => setSecondMobile(e.target.value)}
                  className="tabular-nums"
                  disabled={submitting || isOffline}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="pt-dob">DOB</Label>
                <Input
                  id="pt-dob"
                  type="date"
                  value={dob}
                  onChange={(e) => setDob(e.target.value)}
                  className="tabular-nums"
                  disabled={submitting || isOffline}
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1.5">
                  <Label htmlFor="pt-months">Months</Label>
                  <Input
                    id="pt-months"
                    type="number"
                    min="0"
                    max="11"
                    value={ageMonths}
                    onChange={(e) => setAgeMonths(e.target.value)}
                    className="tabular-nums"
                    disabled={submitting || isOffline}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="pt-days">Days</Label>
                  <Input
                    id="pt-days"
                    type="number"
                    min="0"
                    max="31"
                    value={ageDays}
                    onChange={(e) => setAgeDays(e.target.value)}
                    className="tabular-nums"
                    disabled={submitting || isOffline}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="pt-category">Category</Label>
                <Input
                  id="pt-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  disabled={submitting || isOffline}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="pt-referred">Referred by</Label>
                <Input
                  id="pt-referred"
                  value={referredBy}
                  onChange={(e) => setReferredBy(e.target.value)}
                  disabled={submitting || isOffline}
                />
              </div>

              <div className="col-span-2 space-y-1.5">
                <Label htmlFor="pt-doctor">Doctor</Label>
                <Input
                  id="pt-doctor"
                  value={doctor}
                  onChange={(e) => setDoctor(e.target.value)}
                  disabled={submitting || isOffline}
                />
              </div>

              <div className="col-span-2 space-y-1.5">
                <Label htmlFor="pt-address">Address</Label>
                <Input
                  id="pt-address"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  disabled={submitting || isOffline}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="pt-city">City / District</Label>
                <Input
                  id="pt-city"
                  value={cityDistrict}
                  onChange={(e) => setCityDistrict(e.target.value)}
                  disabled={submitting || isOffline}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="pt-state">State</Label>
                <Input
                  id="pt-state"
                  value={stateName}
                  onChange={(e) => setStateName(e.target.value)}
                  disabled={submitting || isOffline}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="pt-pin">PIN</Label>
                <Input
                  id="pt-pin"
                  value={pinCode}
                  onChange={(e) => setPinCode(e.target.value)}
                  className="tabular-nums"
                  disabled={submitting || isOffline}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="pt-relation">Relation</Label>
                <Input
                  id="pt-relation"
                  value={relation}
                  onChange={(e) => setRelation(e.target.value)}
                  placeholder="Spouse / Child / Parent"
                  disabled={submitting || isOffline}
                />
              </div>

              <div className="col-span-2 space-y-1.5">
                <Label htmlFor="pt-kin">Next of kin</Label>
                <Input
                  id="pt-kin"
                  value={nextOfKin}
                  onChange={(e) => setNextOfKin(e.target.value)}
                  disabled={submitting || isOffline}
                />
              </div>
            </div>
          )}
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-[6px] border border-[#E8C5C3] bg-[#FAEDEC] px-3 py-2 text-[13px] text-[#8E2420]"
          >
            {error}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <Button
            type="button"
            variant="outline"
            onClick={onCancel}
            disabled={submitting}
          >
            Cancel
          </Button>
          <Button type="submit" disabled={submitting || isOffline}>
            {submitting
              ? mode === "register"
                ? "Registering..."
                : "Saving..."
              : mode === "register"
                ? "Register patient"
                : "Save patient"}
          </Button>
        </div>
      </form>
    </div>
  );
}
