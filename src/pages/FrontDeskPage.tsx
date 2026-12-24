import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, usePaginatedQuery, useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import type { Doc, Id } from "../../convex/_generated/dataModel";
import {
  DEPARTMENT_LABELS,
  formatGenderShort,
  formatPatientAgeLabel,
  normalizeIndianMobile,
  paiseToRupeesInput,
  PATIENT_GENDERS,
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
import { PatientStrip } from "../components/PatientStrip";
import { Badge } from "../components/ui/badge";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../components/ui/select";
import { formatIstDateTime, formatPaise } from "../lib/format";
import { createIdempotencyKey } from "../lib/idempotency";
import { cn } from "../lib/utils";

type ViewMode = "search" | "bill" | "register" | "edit";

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

const GENDER_LABELS: Record<PatientGenderValue, string> = {
  male: "Male",
  female: "Female",
  other: "Other",
};

function displayFullName(patient: Doc<"patients">): string {
  return patient.title ? `${patient.title} ${patient.fullName}` : patient.fullName;
}

export function FrontDeskPage() {
  const isOffline = useIsOffline();
  const [view, setView] = useState<ViewMode>("search");
  const [searchTerm, setSearchTerm] = useState("");
  const [highlightIndex, setHighlightIndex] = useState(0);
  const [selectedPatientId, setSelectedPatientId] = useState<Id<"patients"> | null>(
    null
  );
  const [feedback, setFeedback] = useState<{ text: string; nonce: number } | null>(
    null
  );
  const [registerKey, setRegisterKey] = useState<string>(() => createIdempotencyKey());
  const searchInputRef = useRef<HTMLInputElement>(null);

  const selectedPatient = useQuery(
    api.patients.getById,
    selectedPatientId ? { patientId: selectedPatientId } : "skip"
  );

  const trimmedTerm = searchTerm.trim();
  const isSearching = trimmedTerm.length >= 2;

  const searchResults = useQuery(
    api.patients.search,
    view === "search" && isSearching ? { term: trimmedTerm } : "skip"
  );

  const {
    results: recentPatients,
    status: recentStatus,
    loadMore: loadMoreRecent,
  } = usePaginatedQuery(
    api.patients.listRecent,
    view === "search" && !isSearching ? {} : "skip",
    { initialNumItems: 10 }
  );

  const displayedList = isSearching ? searchResults ?? [] : recentPatients;
  const listLoading = isSearching
    ? searchResults === undefined
    : recentStatus === "LoadingFirstPage";

  useEffect(() => {
    setHighlightIndex(0);
  }, [trimmedTerm, displayedList.length]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setView("search");
        setTimeout(() => searchInputRef.current?.focus(), 0);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  function flashSaved(text: string) {
    setFeedback({ text, nonce: Date.now() });
  }

  function openPatient(patientId: Id<"patients">, message?: string) {
    setSelectedPatientId(patientId);
    setView("bill");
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

  function backToSearch() {
    setView("search");
    setFeedback(null);
    setTimeout(() => searchInputRef.current?.focus(), 0);
  }

  const showStrip =
    (view === "bill" || view === "edit") &&
    selectedPatient !== null &&
    selectedPatient !== undefined;

  return (
    <div className="flex flex-col">
      {showStrip && (
        <PatientStrip
          patient={{
            name: displayFullName(selectedPatient),
            ageLabel: formatPatientAgeLabel(selectedPatient),
            sex: formatGenderShort(selectedPatient.gender),
            uhid: selectedPatient.uhid,
            duesPaise: selectedPatient.duesPaise,
          }}
        />
      )}

      <div className="mx-auto w-full max-w-[760px] px-5 py-8">
        {view === "search" && (
          <div className="pt-8 sm:pt-14">
            <h1 className="mb-4 text-[20px] leading-[28px] font-semibold text-[#111C21]">
              Front desk
            </h1>

            <div className="flex flex-col gap-2.5 sm:flex-row">
              <Input
                ref={searchInputRef}
                type="text"
                autoFocus
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                onKeyDown={(e) => {
                  if (displayedList.length === 0) return;
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setHighlightIndex((i) => Math.min(displayedList.length - 1, i + 1));
                  } else if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setHighlightIndex((i) => Math.max(0, i - 1));
                  } else if (e.key === "Enter" && displayedList[highlightIndex]) {
                    e.preventDefault();
                    openPatient(displayedList[highlightIndex]._id);
                  }
                }}
                placeholder="Search patient by mobile, name, or UHID"
                aria-label="Search patient by mobile, name, or UHID"
                className="h-[44px] text-[15px]"
              />
              <Button size="lg" onClick={startRegister} disabled={isOffline}>
                New patient
              </Button>
            </div>

            <div className="mt-4 overflow-hidden rounded-[8px] border border-[#DCE2E6] bg-white">
              {listLoading ? (
                <div className="space-y-3 p-4" aria-busy="true" aria-label="Loading patients">
                  <div className="opd-skel h-7 w-full" />
                  <div className="opd-skel h-7 w-full" />
                  <div className="opd-skel h-7 w-full" />
                </div>
              ) : displayedList.length === 0 ? (
                <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-6 text-[14px] text-[#64747C]">
                  <span>
                    {isSearching
                      ? `No matching patients for "${trimmedTerm}".`
                      : "No patients registered yet."}
                  </span>
                  <Button
                    variant="link"
                    disabled={isOffline}
                    onClick={startRegister}
                  >
                    New patient
                  </Button>
                </div>
              ) : (
                <>
                  {displayedList.map((patient, index) => (
                    <button
                      key={patient._id}
                      type="button"
                      onClick={() => openPatient(patient._id)}
                      className={cn(
                        "flex w-full items-center justify-between gap-4 px-4 py-3 text-left transition-colors duration-[120ms] cursor-pointer",
                        index > 0 && "border-t border-[#DCE2E6]",
                        index === highlightIndex
                          ? "bg-[#E6F2F4]"
                          : "bg-white hover:bg-[#EEF2F5]"
                      )}
                    >
                      <div className="min-w-0">
                        <span className="text-[14px] font-medium text-[#111C21]">
                          {displayFullName(patient)}
                        </span>
                        <span className="ml-2.5 tabular-nums text-[14px] text-[#64747C]">
                          {formatPatientAgeLabel(patient)} /{" "}
                          {formatGenderShort(patient.gender)} · {patient.mobile}
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-3 tabular-nums text-[14px]">
                        <span className="text-[#64747C] whitespace-nowrap">
                          {patient.uhid}
                        </span>
                        {patient.duesPaise > 0 && (
                          <span className="font-medium text-[#9A3D08] whitespace-nowrap">
                            Due {formatPaise(patient.duesPaise)}
                          </span>
                        )}
                      </div>
                    </button>
                  ))}

                  {!isSearching && recentStatus === "CanLoadMore" && (
                    <div className="flex justify-center border-t border-[#DCE2E6] py-3">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => loadMoreRecent(10)}
                      >
                        Load more
                      </Button>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        )}

        {view === "bill" && (
          <PatientBillWorkspace
            patient={selectedPatient}
            isOffline={isOffline}
            feedback={feedback}
            onFeedback={flashSaved}
            onChangePatient={backToSearch}
            onEditPatient={() => {
              setFeedback(null);
              setView("edit");
            }}
            onOpenPatient={(patientId) => openPatient(patientId)}
          />
        )}

        {view === "register" && (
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
            onCancel={backToSearch}
            onOpenExisting={(patientId) => openPatient(patientId)}
            onSaved={(patientId, message) => openPatient(patientId, message)}
          />
        )}

        {view === "edit" && selectedPatient && (
          <PatientFormView
            mode="edit"
            initialPatient={selectedPatient}
            initialMobileHint=""
            idempotencyKey=""
            isOffline={isOffline}
            onCancel={() => {
              setFeedback(null);
              setView("bill");
            }}
            onOpenExisting={(patientId) => openPatient(patientId)}
            onSaved={(patientId, message) => openPatient(patientId, message)}
          />
        )}

        {view === "edit" && selectedPatient === undefined && (
          <div className="mx-auto max-w-[520px] pt-4" aria-busy="true">
            <div className="opd-skel h-64 w-full rounded-[8px]" />
          </div>
        )}
      </div>
    </div>
  );
}

function PatientBillWorkspace({
  patient,
  isOffline,
  feedback,
  onFeedback,
  onChangePatient,
  onEditPatient,
  onOpenPatient,
}: {
  patient: Doc<"patients"> | null | undefined;
  isOffline: boolean;
  feedback: { text: string; nonce: number } | null;
  onFeedback: (text: string) => void;
  onChangePatient: () => void;
  onEditPatient: () => void;
  onOpenPatient: (id: Id<"patients">) => void;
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

  const [recentOpen, setRecentOpen] = useState(false);
  const [familyOpen, setFamilyOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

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

  // Reset draft and auto-focus "Add test or service" whenever a different patient opens.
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
    setRecentOpen(false);
    setFamilyOpen(false);
    setError(null);
    setBillKey(createIdempotencyKey());
    setTimeout(() => serviceSearchRef.current?.focus(), 0);
  }, [patient?._id]);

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
        searchBlob: `${svc.code} ${svc.name} ${svc.alias ?? ""} ${svc.department}`.toLowerCase(),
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
        searchBlob: `${pkg.code} ${pkg.name} ${pkg.alias ?? ""} package`.toLowerCase(),
      });
    }
    return out;
  }, [activeServices, activePackages]);

  const serviceMatches = useMemo(() => {
    const q = serviceQuery.trim().toLowerCase();
    if (!q) return [];
    const tokens = q.split(/\s+/).filter(Boolean);
    return catalogOptions
      .filter((opt) => tokens.every((tok) => opt.searchBlob.includes(tok)))
      .slice(0, 6);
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
    setTimeout(() => serviceSearchRef.current?.focus(), 0);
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
        paymentRef: paymentMode !== "cash" && paymentRef.trim() ? paymentRef.trim() : undefined,
        receivedPaise,
        hideDiscountOnPrint,
        packagePrintMode,
        idempotencyKey: billKey,
      });

      setPrintHideDiscOverride(hideDiscountOnPrint);
      setPrintBillId(res.billId);
      setPrintModalOpen(true);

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

  // Ctrl+Enter / Cmd+Enter triggers Save and print without re-binding on every keystroke.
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

  if (patient === undefined) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading patient">
        <div className="opd-skel h-7 w-40" />
        <div className="opd-skel h-56 w-full rounded-[8px]" />
      </div>
    );
  }

  if (patient === null) {
    return (
      <div className="rounded-[8px] border border-[#DCE2E6] bg-white p-6 space-y-3">
        <p className="text-[14px] text-[#B42318]">Patient record was not found.</p>
        <Button variant="outline" onClick={onChangePatient}>
          Back to search
        </Button>
      </div>
    );
  }

  const otherFamily = (familyMembers ?? []).filter((m) => m._id !== patient._id);
  const catalogLoading =
    activeServices === undefined || activePackages === undefined;

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-[20px] leading-[28px] font-semibold text-[#111C21]">
          New bill
        </h1>
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" onClick={onEditPatient}>
            Edit patient
          </Button>
          <Button variant="ghost" size="sm" onClick={onChangePatient}>
            Change patient
          </Button>
        </div>
      </div>

      {feedback && (
        <div
          key={feedback.nonce}
          role="status"
          className="opd-feedback-wash rounded-[6px] border border-[#DCE2E6] bg-white px-4 py-2 text-[14px] text-[#111C21]"
        >
          {feedback.text}
        </div>
      )}

      <section className="overflow-hidden rounded-[8px] border border-[#DCE2E6] bg-white">
        {/* 1. Add test or service search box */}
        <div className="border-b border-[#DCE2E6] p-4">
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
              } else if (e.key === "Enter" && serviceMatches[serviceHighlight]) {
                e.preventDefault();
                addCatalogItem(serviceMatches[serviceHighlight]);
              }
            }}
            placeholder={
              catalogLoading ? "Loading tests and services..." : "Add test or service"
            }
            aria-label="Add test or service"
            disabled={isOffline || submitting}
          />

          {serviceQuery.trim().length > 0 && !catalogLoading && (
            <div className="mt-1.5 overflow-hidden rounded-[6px] border border-[#DCE2E6] bg-white">
              {serviceMatches.length === 0 ? (
                <div className="px-3 py-2.5 text-[14px] text-[#64747C]">
                  {catalogOptions.length === 0
                    ? "No active services yet. Ask an admin to add services or run seed:seedCatalog."
                    : `No match for "${serviceQuery.trim()}".`}
                </div>
              ) : (
                serviceMatches.map((opt, idx) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => addCatalogItem(opt)}
                    className={cn(
                      "flex w-full items-center justify-between gap-4 px-3 py-2 text-left text-[14px] transition-colors duration-[120ms] cursor-pointer",
                      idx > 0 && "border-t border-[#DCE2E6]",
                      idx === serviceHighlight
                        ? "bg-[#E6F2F4]"
                        : "bg-white hover:bg-[#EEF2F5]"
                    )}
                  >
                    <div className="min-w-0">
                      <span className="font-medium text-[#111C21]">{opt.name}</span>
                      <span className="ml-2 text-[12px] text-[#64747C]">
                        {opt.code} · {opt.subtitle}
                      </span>
                    </div>
                    <span className="shrink-0 tabular-nums text-[#43535B]">
                      {formatPaise(opt.pricePaise)}
                    </span>
                  </button>
                ))
              )}
            </div>
          )}
        </div>

        {/* 2. Bill lines */}
        {lines.length === 0 ? (
          <p className="px-5 py-6 text-[14px] text-[#64747C]">
            No items added yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-[14px]">
              <thead>
                <tr className="border-b border-[#DCE2E6] bg-[#F7F9FA]">
                  <th className="px-5 py-2 text-left text-[12px] font-medium text-[#64747C]">
                    Service
                  </th>
                  <th className="px-3 py-2 text-right text-[12px] font-medium text-[#64747C]">
                    Qty
                  </th>
                  <th className="px-3 py-2 text-right text-[12px] font-medium text-[#64747C]">
                    Amount
                  </th>
                  <th className="px-4 py-2 text-right text-[12px] font-medium text-[#64747C]" />
                </tr>
              </thead>
              <tbody>
                {lines.map((line) => (
                  <tr
                    key={line.key}
                    className="border-b border-[#DCE2E6] last:border-b-0"
                  >
                    <td className="px-5 py-2.5 text-[#111C21]">
                      <div className="font-medium">{line.name}</div>
                      <div className="text-[12px] text-[#64747C]">
                        {line.code}
                        {line.kind === "package" ? " · Package" : ""}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <Input
                        type="number"
                        min={1}
                        max={999}
                        step={1}
                        value={line.quantity}
                        aria-label={`Quantity for ${line.name}`}
                        disabled={submitting || isOffline}
                        onChange={(e) => {
                          const qty = Math.max(
                            1,
                            Math.min(999, parseInt(e.target.value, 10) || 1)
                          );
                          setLines((prev) =>
                            prev.map((item) =>
                              item.key === line.key ? { ...item, quantity: qty } : item
                            )
                          );
                        }}
                        className="ml-auto h-8 w-16 px-2 text-right tabular-nums text-[#111C21]"
                      />
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums font-medium text-[#111C21] whitespace-nowrap">
                      {formatPaise(line.unitPricePaise * line.quantity)}
                    </td>
                    <td className="px-4 py-2.5 text-right whitespace-nowrap">
                      <Button
                        variant="link"
                        size="sm"
                        disabled={submitting || isOffline}
                        onClick={() => {
                          setLines((prev) => prev.filter((item) => item.key !== line.key));
                          setTimeout(() => serviceSearchRef.current?.focus(), 0);
                        }}
                      >
                        Remove
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* 3. Discount link + Remarks + Total above payment */}
        <div className="space-y-4 border-t border-[#DCE2E6] p-5">
          <div className="flex flex-wrap items-center gap-5">
            <button
              type="button"
              onClick={() => setDiscountOpen((open) => !open)}
              className="text-[14px] font-medium text-[#0B5D6B] hover:underline cursor-pointer"
            >
              {discountOpen ? "Hide discount" : "Add discount"}
            </button>
            <button
              type="button"
              onClick={() => setRemarksOpen((open) => !open)}
              className="text-[14px] font-medium text-[#0B5D6B] hover:underline cursor-pointer"
            >
              {remarksOpen ? "Hide remarks" : "Remarks / home collector"}
            </button>
          </div>

          {discountOpen && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="bill-discount">Discount (₹)</Label>
                <Input
                  id="bill-discount"
                  type="text"
                  inputMode="decimal"
                  value={discountInput}
                  onChange={(e) => setDiscountInput(e.target.value)}
                  placeholder="0"
                  className="text-right tabular-nums"
                  disabled={submitting || isOffline}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="bill-discount-cat">Category</Label>
                <Input
                  id="bill-discount-cat"
                  value={discountCategory}
                  onChange={(e) => setDiscountCategory(e.target.value)}
                  placeholder="Staff / Senior"
                  disabled={submitting || isOffline}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="bill-discount-approver">Approver</Label>
                <Input
                  id="bill-discount-approver"
                  value={discountApprover}
                  onChange={(e) => setDiscountApprover(e.target.value)}
                  placeholder="Required if discounted"
                  disabled={submitting || isOffline}
                />
              </div>
            </div>
          )}

          {remarksOpen && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="bill-collector">Home collector</Label>
                <Input
                  id="bill-collector"
                  value={homeCollector}
                  onChange={(e) => setHomeCollector(e.target.value)}
                  disabled={submitting || isOffline}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="bill-remarks">Remarks</Label>
                <Input
                  id="bill-remarks"
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  disabled={submitting || isOffline}
                />
              </div>
            </div>
          )}

          {/* Total above payment */}
          <div className="flex items-baseline justify-between border-t border-[#DCE2E6] pt-3 tabular-nums">
            <span className="text-[14px] font-medium text-[#43535B]">Total</span>
            <span className="text-[20px] leading-7 font-semibold text-[#111C21]">
              {formatPaise(netPaise)}
            </span>
          </div>

          {/* Payment mode and Received side by side */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="bill-pay-mode">Payment mode</Label>
              <Select
                value={paymentMode}
                onValueChange={(value) => setPaymentMode(value as PaymentModeValue)}
                disabled={submitting || isOffline}
              >
                <SelectTrigger id="bill-pay-mode">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PAYMENT_MODES.map((mode) => (
                    <SelectItem key={mode} value={mode}>
                      {PAYMENT_MODE_LABELS[mode]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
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
                className="text-right tabular-nums"
                disabled={submitting || isOffline}
              />
            </div>
          </div>

          {paymentMode !== "cash" && (
            <div className="space-y-1.5">
              <Label htmlFor="bill-pay-ref">Payment reference</Label>
              <Input
                id="bill-pay-ref"
                value={paymentRef}
                onChange={(e) => setPaymentRef(e.target.value)}
                placeholder="UPI ref / transaction ID"
                className="tabular-nums"
                disabled={submitting || isOffline}
              />
            </div>
          )}

          {/* Print options */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <label className="inline-flex items-center gap-2 text-[13px] text-[#43535B] cursor-pointer">
              <input
                type="checkbox"
                checked={hideDiscountOnPrint}
                onChange={(e) => setHideDiscountOnPrint(e.target.checked)}
                disabled={submitting || isOffline}
                className="size-4 accent-[#0B5D6B]"
              />
              Hide discount on print
            </label>

            {lines.some((l) => l.kind === "package") && (
              <div className="flex items-center gap-2 text-[13px] text-[#43535B]">
                <span>Package print</span>
                <Select
                  value={packagePrintMode}
                  onValueChange={(value) =>
                    setPackagePrintMode(value as "summary" | "itemized")
                  }
                  disabled={submitting || isOffline}
                >
                  <SelectTrigger className="h-8 w-[116px] text-[13px]" aria-label="Package print mode">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="summary">Summary</SelectItem>
                    <SelectItem value="itemized">Itemized</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-[6px] border border-[#F3C4C0] bg-[#FDF2F2] px-3 py-2 text-[14px] text-[#B42318]"
            >
              {error}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="min-h-[20px] tabular-nums text-[14px]">
              {duePaise > 0 && (
                <span className="font-medium text-[#9A3D08]">
                  Due {formatPaise(duePaise)}
                </span>
              )}
            </div>
            <Button
              onClick={handleSaveAndPrint}
              disabled={submitting || isOffline || lines.length === 0}
            >
              {submitting ? "Saving..." : "Save and print"}
            </Button>
          </div>
        </div>
      </section>

      {/* Recent bills stay collapsed */}
      <div className="overflow-hidden rounded-[8px] border border-[#DCE2E6] bg-white">
        <button
          type="button"
          aria-expanded={recentOpen}
          onClick={() => setRecentOpen((open) => !open)}
          className="flex w-full items-center justify-between px-5 py-3 text-[14px] font-medium text-[#111C21] transition-colors duration-[120ms] hover:bg-[#EEF2F5] cursor-pointer"
        >
          <span className="tabular-nums">
            Recent bills ({recentBills.length}
            {recentBillsStatus === "CanLoadMore" ? "+" : ""})
          </span>
          <span className="text-[#0B5D6B]">{recentOpen ? "Hide" : "Show"}</span>
        </button>

        {recentOpen && (
          <div className="divide-y divide-[#DCE2E6] border-t border-[#DCE2E6]">
            {recentBillsStatus === "LoadingFirstPage" && (
              <div className="p-4">
                <div className="opd-skel h-6 w-full" />
              </div>
            )}
            {recentBillsStatus !== "LoadingFirstPage" &&
              recentBills.length === 0 && (
                <p className="px-5 py-4 text-[14px] text-[#64747C]">
                  No previous bills.
                </p>
              )}
            {recentBills.map((bill) => (
              <div
                key={bill._id}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-[14px]"
              >
                <div className="tabular-nums">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-[#111C21]">
                      {bill.billNo}
                    </span>
                    {bill.status === "cancelled" && (
                      <Badge variant="destructive">Cancelled</Badge>
                    )}
                    {bill.status === "partial" && (
                      <Badge variant="warning">Due {formatPaise(bill.duePaise)}</Badge>
                    )}
                  </div>
                  <div className="text-[12px] text-[#64747C]">
                    {formatIstDateTime(bill.createdAt)} · {formatPaise(bill.netPaise)}
                    {bill.labNo ? ` · ${bill.labNo}` : ""}
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <Button
                    variant="link"
                    size="sm"
                    onClick={() => {
                      setPrintHideDiscOverride(false);
                      setPrintBillId(bill._id);
                      setPrintModalOpen(true);
                    }}
                  >
                    Print
                  </Button>
                  <Button
                    variant="link"
                    size="sm"
                    onClick={() => {
                      setPrintHideDiscOverride(true);
                      setPrintBillId(bill._id);
                      setPrintModalOpen(true);
                    }}
                  >
                    Print no disc
                  </Button>
                  {bill.status === "partial" && bill.duePaise > 0 && (
                    <Button
                      variant="link"
                      size="sm"
                      disabled={isOffline}
                      onClick={() => setCollectDueTarget(bill)}
                    >
                      Collect due
                    </Button>
                  )}
                  {bill.status !== "cancelled" && (
                    <Button
                      variant="link"
                      size="sm"
                      disabled={isOffline}
                      onClick={() => {
                        setCancelTarget(bill);
                        setCancelReason("");
                        setCancelError(null);
                      }}
                    >
                      Cancel
                    </Button>
                  )}
                </div>
              </div>
            ))}

            {recentBillsStatus === "CanLoadMore" && (
              <div className="flex justify-center py-3">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => loadMoreBills(10)}
                >
                  Load more
                </Button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Shared-phone family members collapsed */}
      {otherFamily.length > 0 && (
        <div className="overflow-hidden rounded-[8px] border border-[#DCE2E6] bg-white">
          <button
            type="button"
            aria-expanded={familyOpen}
            onClick={() => setFamilyOpen((open) => !open)}
            className="flex w-full items-center justify-between px-5 py-3 text-[14px] font-medium text-[#111C21] transition-colors duration-[120ms] hover:bg-[#EEF2F5] cursor-pointer"
          >
            <span className="tabular-nums">
              Family on {patient.mobile} ({otherFamily.length})
            </span>
            <span className="text-[#0B5D6B]">{familyOpen ? "Hide" : "Show"}</span>
          </button>

          {familyOpen && (
            <div className="divide-y divide-[#DCE2E6] border-t border-[#DCE2E6]">
              {otherFamily.map((member) => (
                <button
                  key={member._id}
                  type="button"
                  onClick={() => onOpenPatient(member._id)}
                  className="flex w-full items-center justify-between gap-4 px-5 py-2.5 text-left text-[14px] transition-colors duration-[120ms] hover:bg-[#EEF2F5] cursor-pointer"
                >
                  <div>
                    <span className="font-medium text-[#111C21]">
                      {displayFullName(member)}
                    </span>
                    <span className="ml-2.5 tabular-nums text-[#64747C]">
                      {formatPatientAgeLabel(member)} / {formatGenderShort(member.gender)}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-3 tabular-nums">
                    <span className="text-[#64747C] whitespace-nowrap">
                      {member.uhid}
                    </span>
                    {member.duesPaise > 0 && (
                      <span className="font-medium text-[#9A3D08] whitespace-nowrap">
                        Due {formatPaise(member.duesPaise)}
                      </span>
                    )}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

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
                  {cancelTarget.billNo} ({formatPaise(cancelTarget.netPaise)}) will be marked cancelled and removed from dues. Bills are never deleted.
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
              className="rounded-[6px] border border-[#F3C4C0] bg-[#FDF2F2] px-3 py-2 text-[14px] text-[#B42318]"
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
              onClick={handleConfirmCancel}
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
    <div className="mx-auto max-w-[520px] pt-2">
      <div className="mb-4 flex items-center justify-between gap-4">
        <h1 className="text-[20px] leading-[28px] font-semibold text-[#111C21]">
          {mode === "register" ? "New patient" : "Edit patient"}
        </h1>
        <Button variant="ghost" size="sm" onClick={onCancel} disabled={submitting}>
          Back
        </Button>
      </div>

      <form
        onSubmit={handleSubmit}
        noValidate
        className="space-y-4 rounded-[8px] border border-[#DCE2E6] bg-white p-6"
      >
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
          <div className="rounded-[6px] border border-[#F2CFA0] bg-[#FEF6EA] p-3 text-[14px] text-[#9A3D08]">
            <div className="mb-1.5 font-medium">
              Already registered on this mobile ({sharedFamily.length})
            </div>
            <div className="space-y-1">
              {sharedFamily.map((member) => (
                <div
                  key={member._id}
                  className="flex items-center justify-between gap-2"
                >
                  <span className="tabular-nums text-[#111C21]">
                    {displayFullName(member)} ({formatPatientAgeLabel(member)} /{" "}
                    {formatGenderShort(member.gender)})
                  </span>
                  <button
                    type="button"
                    onClick={() => onOpenExisting(member._id)}
                    className="text-[14px] font-medium text-[#0B5D6B] hover:underline cursor-pointer"
                  >
                    Open
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <Label htmlFor="pt-gender">Gender</Label>
            <Select
              value={gender}
              onValueChange={(value) => setGender(value as PatientGenderValue)}
              disabled={submitting || isOffline}
            >
              <SelectTrigger id="pt-gender">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PATIENT_GENDERS.map((g) => (
                  <SelectItem key={g} value={g}>
                    {GENDER_LABELS[g]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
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

        <div className="pt-1">
          <button
            type="button"
            onClick={() => setMoreOpen((open) => !open)}
            className="text-[14px] font-medium text-[#0B5D6B] hover:underline cursor-pointer"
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
            className="rounded-[6px] border border-[#F3C4C0] bg-[#FDF2F2] px-3 py-2 text-[14px] leading-5 text-[#B42318]"
          >
            {error}
          </div>
        )}

        <div className="flex justify-end pt-2">
          <Button type="submit" disabled={submitting || isOffline}>
            {submitting
              ? mode === "register"
                ? "Registering..."
                : "Saving..."
              : mode === "register"
                ? "Register patient"
                : "Save changes"}
          </Button>
        </div>
      </form>
    </div>
  );
}
