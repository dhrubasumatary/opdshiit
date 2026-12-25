import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, usePaginatedQuery, useQuery } from "convex/react";
import {
  ArrowLeft,
  Loader2,
  MoreHorizontal,
  Plus,
  ReceiptText,
  Search,
  Users,
  X,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useSearchParams } from "react-router";
import { toast } from "sonner";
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
import { CopyChip } from "../components/ActionStateButton";
import { BillReceiptPrint } from "../components/BillReceiptPrint";
import { CollectDueDialog } from "../components/CollectDueDialog";
import { DepartmentIconChip } from "../components/DepartmentBadge";
import { BillLedgerPane } from "../components/front-desk/BillLedgerPane";
import { formatMobileDisplay } from "../components/front-desk/omnibar";
import { PatientDirectoryView } from "../components/front-desk/PatientDirectoryView";
import { PatientFormView } from "../components/front-desk/PatientFormView";
import { RecentBillsSection } from "../components/front-desk/RecentBillsSection";
import {
  displayFullName,
  TOP_SIX_CODES,
  type CatalogOption,
  type DraftBillLine,
} from "../components/front-desk/types";
import { useIsOffline } from "../components/OfflineBanner";
import { ReportPrintSheet } from "../components/ReportPrintSheet";
import { RupeeDisplay } from "../components/RupeeDisplay";
import { Alert, AlertDescription } from "../components/ui/alert";
import { Avatar } from "../components/ui/avatar";
import { Button } from "../components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "../components/ui/dropdown-menu";
import { Input } from "../components/ui/input";
import { Kbd } from "../components/ui/kbd";
import { Label } from "../components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "../components/ui/popover";
import { ScrollArea } from "../components/ui/scroll-area";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "../components/ui/sheet";
import { Skeleton } from "../components/ui/skeleton";
import { StatusDot } from "../components/ui/status-dot";
import { ToggleGroup, ToggleGroupItem } from "../components/ui/toggle-group";
import { formatPaise } from "../lib/format";
import { createIdempotencyKey } from "../lib/idempotency";
import { ROW_TRANSITION, useActionFeedback, VIEW_TRANSITION } from "../lib/motion";
import { useSession } from "../lib/session";
import { shouldIgnoreShortcut } from "../lib/shortcuts";
import { cn } from "../lib/utils";

type CatalogTab = "popular" | "opd" | "lab" | "imaging" | "packages" | "history";

const LAB_DEPTS = new Set([
  "hematology",
  "biochemistry",
  "microbiology",
  "histopathology",
]);

function PosLoadingSkeleton() {
  return (
    <div className="flex flex-1 flex-col gap-3 lg:h-full lg:min-h-0">
      <div className="opd-inset-card flex h-13 shrink-0 items-center gap-3 rounded-2xl px-4">
        <Skeleton className="h-7 w-20 rounded-full" />
        <Skeleton className="size-8 rounded-full" />
        <Skeleton className="h-4 w-48" />
      </div>
      <div className="opd-pos-grid flex-1 gap-4 lg:min-h-0">
        <div className="opd-inset-card rounded-2xl p-4">
          <Skeleton className="mb-3 h-10 w-full rounded-xl" />
          <Skeleton className="mb-4 h-8 w-80 rounded-full" />
          <div className="grid grid-cols-2 gap-2 xl:grid-cols-3">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <Skeleton key={i} className="h-18 rounded-xl" />
            ))}
          </div>
        </div>
        <div className="opd-inset-card hidden rounded-2xl p-4 lg:block">
          <Skeleton className="h-full w-full rounded-xl" />
        </div>
      </div>
    </div>
  );
}

export function FrontDeskPage() {
  const { canQuery } = useSession();
  const isOffline = useIsOffline();
  const [searchParams, setSearchParams] = useSearchParams();
  const [searchTerm, setSearchTerm] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [selectedPatientId, setSelectedPatientId] =
    useState<Id<"patients"> | null>(null);
  const [registerOpen, setRegisterOpen] = useState(false);
  const [registerNameHint, setRegisterNameHint] = useState("");
  const [registerMobileHint, setRegisterMobileHint] = useState("");
  const [registerKey, setRegisterKey] = useState<string>(() =>
    createIdempotencyKey()
  );
  const [editOpen, setEditOpen] = useState(false);
  const [sheetCollectTarget, setSheetCollectTarget] =
    useState<Doc<"bills"> | null>(null);

  useEffect(() => {
    const id = window.setTimeout(() => setDebouncedSearch(searchTerm.trim()), 120);
    return () => window.clearTimeout(id);
  }, [searchTerm]);

  const pendingDuesCountData = useQuery(
    api.collection.getPendingDuesCount,
    canQuery ? {} : "skip"
  );

  useEffect(() => {
    const patientParam = searchParams.get("patientId");
    const actionParam = searchParams.get("action");
    if (patientParam) {
      setSelectedPatientId(patientParam as Id<"patients">);
      setSearchTerm("");
      setSearchParams({}, { replace: true });
    } else if (actionParam === "register") {
      openRegister("", "");
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const selectedPatient = useQuery(
    api.patients.getById,
    canQuery && selectedPatientId ? { patientId: selectedPatientId } : "skip"
  );

  const isSearching = debouncedSearch.length >= 2;
  const searchResults = useQuery(
    api.patients.search,
    canQuery && !selectedPatientId && isSearching
      ? { term: debouncedSearch }
      : "skip"
  );

  function openPatient(patientId: Id<"patients">, message?: string) {
    setRegisterOpen(false);
    setEditOpen(false);
    setSelectedPatientId(patientId);
    setSearchTerm("");
    if (message) toast.success(message);
  }

  function openRegister(nameHint: string, mobileHint: string) {
    const fallbackMobile = /^\d{10}$/.test(normalizeIndianMobile(searchTerm))
      ? normalizeIndianMobile(searchTerm)
      : "";
    setRegisterNameHint(nameHint);
    setRegisterMobileHint(mobileHint || fallbackMobile);
    setRegisterKey(createIdempotencyKey());
    setRegisterOpen(true);
  }

  function changePatient() {
    setSelectedPatientId(null);
  }

  return (
    <>
      <AnimatePresence mode="wait" initial={false}>
        {!selectedPatientId ? (
          <motion.div
            key="fd-directory"
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={VIEW_TRANSITION}
            className="flex min-h-0 flex-1 flex-col lg:h-full"
          >
            <PatientDirectoryView
              searchTerm={searchTerm}
              setSearchTerm={setSearchTerm}
              searchResults={searchResults}
              searchLoading={searchTerm.trim().length >= 2 && (searchResults === undefined || debouncedSearch !== searchTerm.trim())}
              isOffline={isOffline}
              pendingDuesCount={pendingDuesCountData?.count}
              pendingDuesCapped={pendingDuesCountData?.capped}
              onOpenPatient={openPatient}
              onOpenRegister={openRegister}
              onCollectDue={setSheetCollectTarget}
            />
          </motion.div>
        ) : !selectedPatient ? (
          <motion.div
            key="fd-pos-loading"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={ROW_TRANSITION}
            className="flex min-h-0 flex-1 flex-col lg:h-full"
          >
            <PosLoadingSkeleton />
          </motion.div>
        ) : (
          <motion.div
            key={`fd-pos-${selectedPatient._id}`}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={VIEW_TRANSITION}
            className="flex min-h-0 flex-1 flex-col lg:h-full"
          >
            <FrontDeskPosWorkspace
              patient={selectedPatient}
              isOffline={isOffline}
              paused={registerOpen || editOpen}
              onOpenPatient={openPatient}
              onStartRegister={() => openRegister("", "")}
              onChangePatient={changePatient}
              onEditPatient={() => setEditOpen(true)}
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* New patient modal */}
      <Dialog open={registerOpen} onOpenChange={setRegisterOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>New patient</DialogTitle>
            <DialogDescription>
              Only name, mobile, gender, and age are required.
            </DialogDescription>
          </DialogHeader>
          <DialogBody className="p-0">
            <PatientFormView
              inDialog
              mode="register"
              initialPatient={null}
              initialNameHint={registerNameHint}
              initialMobileHint={registerMobileHint}
              idempotencyKey={registerKey}
              isOffline={isOffline}
              onCancel={() => setRegisterOpen(false)}
              onOpenExisting={(patientId) => openPatient(patientId)}
              onSaved={(patientId, message) => openPatient(patientId, message)}
            />
          </DialogBody>
        </DialogContent>
      </Dialog>

      {/* Edit patient modal */}
      <Dialog open={editOpen && Boolean(selectedPatient)} onOpenChange={setEditOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Edit patient</DialogTitle>
            <DialogDescription>
              Updates reflect on open unsigned orders automatically.
            </DialogDescription>
          </DialogHeader>
          <DialogBody className="p-0">
            {selectedPatient && (
              <PatientFormView
                inDialog
                mode="edit"
                initialPatient={selectedPatient}
                initialMobileHint=""
                idempotencyKey=""
                isOffline={isOffline}
                onCancel={() => setEditOpen(false)}
                onOpenExisting={(patientId) => openPatient(patientId)}
                onSaved={(patientId, message) => {
                  setEditOpen(false);
                  toast.success(message);
                  if (patientId !== selectedPatient._id) {
                    openPatient(patientId);
                  }
                }}
              />
            )}
          </DialogBody>
        </DialogContent>
      </Dialog>

      <CollectDueDialog
        bill={sheetCollectTarget}
        isOffline={isOffline}
        onOpenChange={(open) => {
          if (!open) setSheetCollectTarget(null);
        }}
        onCollected={(msg) => toast.success(msg)}
      />
    </>
  );
}

function FrontDeskPosWorkspace({
  patient,
  isOffline,
  paused = false,
  onOpenPatient,
  onStartRegister,
  onChangePatient,
  onEditPatient,
}: {
  patient: Doc<"patients">;
  isOffline: boolean;
  paused?: boolean;
  onOpenPatient: (id: Id<"patients">, message?: string) => void;
  onStartRegister: () => void;
  onChangePatient: () => void;
  onEditPatient: () => void;
}) {
  const { canQuery } = useSession();
  const activeServices = useQuery(api.services.listActive, canQuery ? {} : "skip");
  const activePackages = useQuery(api.packages.listActive, canQuery ? {} : "skip");
  const facility = useQuery(api.facility.get, canQuery ? {} : "skip");
  const createBill = useMutation(api.bills.create);
  const cancelBill = useMutation(api.bills.cancel);

  const familyMembers = useQuery(
    api.patients.findByMobile,
    canQuery ? { mobile: patient.mobile } : "skip"
  );

  const {
    results: recentBills,
    status: recentBillsStatus,
    loadMore: loadMoreBills,
  } = usePaginatedQuery(
    api.bills.listByPatient,
    canQuery ? { patientId: patient._id } : "skip",
    { initialNumItems: 10 }
  );

  const serviceSearchRef = useRef<HTMLInputElement>(null);
  const [catalogTab, setCatalogTab] = useState<CatalogTab>("popular");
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

  const [paymentMode, setPaymentMode] =
    useState<Exclude<PaymentModeValue, "split">>("cash");
  const [paymentRef, setPaymentRef] = useState("");
  const [upiConfirmed, setUpiConfirmed] = useState(false);
  const [receivedInput, setReceivedInput] = useState("0");
  const [receivedEdited, setReceivedEdited] = useState(false);

  const [hideDiscountOnPrint, setHideDiscountOnPrint] = useState(false);
  const [packagePrintMode, setPackagePrintMode] = useState<
    "summary" | "itemized"
  >("summary");

  const [showAllBills, setShowAllBills] = useState(false);
  const [mobileBillOpen, setMobileBillOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const billFeedback = useActionFeedback();

  const [printBillId, setPrintBillId] = useState<Id<"bills"> | null>(null);
  const [printHideDiscOverride, setPrintHideDiscOverride] = useState<
    boolean | undefined
  >(undefined);
  const [printPackageModeOverride, setPrintPackageModeOverride] = useState<
    "summary" | "itemized" | undefined
  >(undefined);
  const [printModalOpen, setPrintModalOpen] = useState(false);

  const [signedReportLabNo, setSignedReportLabNo] = useState<string | null>(
    null
  );
  const [signedReportOpen, setSignedReportOpen] = useState(false);

  const [cancelTarget, setCancelTarget] = useState<Doc<"bills"> | null>(null);
  const [collectDueTarget, setCollectDueTarget] = useState<Doc<"bills"> | null>(
    null
  );
  const [cancelReason, setCancelReason] = useState("");
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);

  const billToPrint = useQuery(
    api.bills.getById,
    canQuery && printBillId ? { billId: printBillId } : "skip"
  );

  const recentLabNos = useMemo(
    () =>
      recentBills
        .map((b) => b.labNo)
        .filter((l): l is string => Boolean(l)),
    [recentBills]
  );
  const reportSummaries = useQuery(
    api.orders.getBillReportSummaries,
    canQuery && recentLabNos.length > 0 ? { labNos: recentLabNos } : "skip"
  );

  const signedPacketForReceipt = useQuery(
    api.reports.getSignedLabPacketForReceipt,
    canQuery && signedReportOpen && signedReportLabNo
      ? { labNo: signedReportLabNo }
      : "skip"
  );

  useEffect(() => {
    if (
      signedReportOpen &&
      signedPacketForReceipt !== undefined &&
      signedPacketForReceipt.length === 0
    ) {
      setSignedReportOpen(false);
      setSignedReportLabNo(null);
      toast.error("No signed reports available yet for this Lab No.");
    }
  }, [signedReportOpen, signedPacketForReceipt]);

  useEffect(() => {
    if (printModalOpen && billToPrint === null) {
      setPrintModalOpen(false);
      setPrintBillId(null);
      toast.error("Bill receipt could not be loaded.");
    }
  }, [printModalOpen, billToPrint]);

  useEffect(() => {
    setLines([]);
    setServiceQuery("");
    setCatalogTab("popular");
    setDiscountOpen(false);
    setDiscountInput("");
    setDiscountCategory("");
    setDiscountApprover("");
    setRemarksOpen(false);
    setRemarks("");
    setHomeCollector("");
    setPaymentMode("cash");
    setPaymentRef("");
    setUpiConfirmed(false);
    setReceivedEdited(false);
    setReceivedInput("0");
    setHideDiscountOnPrint(false);
    setPackagePrintMode("summary");
    setShowAllBills(false);
    setError(null);
    setBillKey(createIdempotencyKey());
  }, [patient._id]);

  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  useEffect(() => {
    function handleSlash(event: KeyboardEvent) {
      if (pausedRef.current) return;
      if (event.key !== "/" || shouldIgnoreShortcut(event)) return;
      event.preventDefault();
      serviceSearchRef.current?.focus();
    }
    window.addEventListener("keydown", handleSlash);
    return () => window.removeEventListener("keydown", handleSlash);
  }, []);

  const catalogOptions = useMemo<CatalogOption[]>(() => {
    const out: CatalogOption[] = [];
    const svcRequiresReport = new Map<string, boolean>();
    for (const svc of activeServices ?? []) {
      svcRequiresReport.set(svc._id, svc.requiresReport);
      const subParts = [DEPARTMENT_LABELS[svc.department], svc.code];
      if (svc.sampleType) subParts.push(svc.sampleType);
      out.push({
        key: `svc:${svc._id}`,
        kind: "service",
        serviceId: svc._id,
        code: svc.code,
        name: svc.name,
        subtitle: subParts.join(" · "),
        department: svc.department,
        reportableCount: svc.requiresReport ? 1 : 0,
        pricePaise: svc.pricePaise,
        searchBlob:
          `${svc.code} ${svc.name} ${svc.alias ?? ""} ${svc.department} ${svc.sampleType ?? ""}`.toLowerCase(),
      });
    }
    for (const pkg of activePackages ?? []) {
      const reportableInPkg = pkg.includedServices.filter(
        (s) => svcRequiresReport.get(s._id) === true
      ).length;
      out.push({
        key: `pkg:${pkg._id}`,
        kind: "package",
        packageId: pkg._id,
        code: pkg.code,
        name: pkg.name,
        subtitle:
          pkg.includedServices.length > 0
            ? `${pkg.includedServices.length} tests`
            : "Package",
        includedCodes: pkg.includedServices.map((s) => s.code),
        reportableCount: reportableInPkg,
        pricePaise: pkg.pricePaise,
        searchBlob:
          `${pkg.code} ${pkg.name} ${pkg.alias ?? ""} package`.toLowerCase(),
      });
    }
    return out;
  }, [activeServices, activePackages]);

  const consultOptions = useMemo(
    () =>
      catalogOptions.filter(
        (opt) => opt.kind === "service" && opt.department === "opd"
      ),
    [catalogOptions]
  );

  const labOptions = useMemo(
    () =>
      catalogOptions.filter(
        (opt) =>
          opt.kind === "service" &&
          opt.department !== undefined &&
          LAB_DEPTS.has(opt.department)
      ),
    [catalogOptions]
  );

  const imagingOptions = useMemo(
    () =>
      catalogOptions.filter(
        (opt) =>
          opt.kind === "service" &&
          (opt.department === "radiology" || opt.department === "procedure")
      ),
    [catalogOptions]
  );

  const packageOptions = useMemo(
    () => catalogOptions.filter((opt) => opt.kind === "package"),
    [catalogOptions]
  );

  // Curated single flat grid so Popular fits inside 1280×720 with zero scrolling slop!
  const popularOptions = useMemo<CatalogOption[]>(() => {
    const byCode = new Map<string, CatalogOption>();
    for (const opt of catalogOptions) {
      if (opt.kind === "service") byCode.set(opt.code, opt);
    }
    const curatedLabs = TOP_SIX_CODES.map((c) => byCode.get(c)).filter(
      (opt): opt is CatalogOption => opt !== undefined
    );
    const list: CatalogOption[] = [
      ...consultOptions.slice(0, 3),
      ...(curatedLabs.length > 0 ? curatedLabs : labOptions.slice(0, 6)),
      ...imagingOptions.slice(0, 2),
      ...packageOptions.slice(0, 2),
    ];
    const seen = new Set<string>();
    return list.filter((opt) => {
      if (seen.has(opt.key)) return false;
      seen.add(opt.key);
      return true;
    });
  }, [catalogOptions, consultOptions, labOptions, imagingOptions, packageOptions]);

  const activeCatalogItems = useMemo(() => {
    switch (catalogTab) {
      case "opd":
        return consultOptions;
      case "lab":
        return labOptions;
      case "imaging":
        return imagingOptions;
      case "packages":
        return packageOptions;
      case "popular":
      default:
        return popularOptions;
    }
  }, [
    catalogTab,
    consultOptions,
    labOptions,
    imagingOptions,
    packageOptions,
    popularOptions,
  ]);

  const serviceMatches = useMemo(() => {
    const q = serviceQuery.trim().toLowerCase();
    if (!q) return [];
    const tokens = q.split(/\s+/).filter(Boolean);
    return catalogOptions
      .filter((opt) => tokens.every((tok) => opt.searchBlob.includes(tok)))
      .slice(0, 12);
  }, [catalogOptions, serviceQuery]);

  useEffect(() => {
    setServiceHighlight(0);
  }, [serviceQuery]);

  const grossPaise = lines.reduce(
    (sum, line) => sum + line.unitPricePaise * line.quantity,
    0
  );
  const parsedDiscountPaise = rupeesInputToPaise(discountInput);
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
          department: option.department,
          reportableCount: option.reportableCount,
          unitPricePaise: option.pricePaise,
          quantity: 1,
        },
      ];
    });
    setServiceQuery("");
    setError(null);
  }

  function resetDraftBill() {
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
    setUpiConfirmed(false);
    setReceivedEdited(false);
    setReceivedInput("0");
    setHideDiscountOnPrint(false);
    setPackagePrintMode("summary");
    setError(null);
    setBillKey(createIdempotencyKey());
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
      setError("Add at least one consultation, test, or package.");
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
      setError("Approver is required when a discount is applied.");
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
    if (
      paymentMode === "upi" &&
      receivedPaise > 0 &&
      Boolean(facility?.upiVpa?.trim()) &&
      !upiConfirmed
    ) {
      setError("Confirm UPI receipt before saving.");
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
      setPrintPackageModeOverride(packagePrintMode);
      setPrintBillId(res.billId);
      setMobileBillOpen(false);
      setPrintModalOpen(true);

      resetDraftBill();
      billFeedback.flashSuccess();
      const reportableQty = lines.reduce(
        (sum, l) => sum + l.reportableCount * l.quantity,
        0
      );
      toast.success(
        res.labNo
          ? `Billed ${res.billNo} · Sent ${reportableQty > 0 ? reportableQty : "tests"} to Lab`
          : `Billed ${res.billNo}`,
        {
          action: {
            label: "Next patient",
            onClick: onChangePatient,
          },
        }
      );
    } catch (err) {
      billFeedback.flashError();
      setError(extractErrorMessage(err, "Could not save bill."));
    } finally {
      setSubmitting(false);
    }
  }

  const shortcutStateRef = useRef({
    handleSaveAndPrint,
    paused,
    printModalOpen,
    signedReportOpen,
    cancelTarget,
    collectDueTarget,
  });
  shortcutStateRef.current = {
    handleSaveAndPrint,
    paused,
    printModalOpen,
    signedReportOpen,
    cancelTarget,
    collectDueTarget,
  };

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      const state = shortcutStateRef.current;
      if (
        (event.ctrlKey || event.metaKey) &&
        event.key === "Enter" &&
        !state.paused &&
        !state.printModalOpen &&
        !state.signedReportOpen &&
        state.cancelTarget === null &&
        state.collectDueTarget === null &&
        !document.querySelector('[role="dialog"], [role="alertdialog"]')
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
      toast.success(`Cancelled ${cancelTarget.billNo}.`);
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
      setCatalogTab("history");
      setShowAllBills(true);
    }
  }

  const qtyByKey = new Map(lines.map((l) => [l.key, l.quantity]));
  const otherFamily = (familyMembers ?? []).filter(
    (m) => m._id !== patient._id
  );
  const catalogLoading =
    activeServices === undefined || activePackages === undefined;
  const hasUnpaidRecentBill = recentBills.some(
    (b) => b.status === "partial" && b.duePaise > 0
  );

  return (
    <div className="flex flex-col gap-3 pb-24 lg:h-full lg:min-h-0 lg:pb-0">
      {/* Unified compact single-row patient bar (~52px) */}
      <section
        aria-label="Active patient summary"
        className="opd-inset-card flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-2xl px-3 py-2 sm:px-4"
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onChangePatient}
            className="gap-1 rounded-full px-2 text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="size-4" />
            <span className="hidden sm:inline">Patients</span>
          </Button>

          <span className="h-5 w-px bg-glass-divider" aria-hidden="true" />

          <Avatar name={displayFullName(patient)} fallback="PT" tone="accent" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="truncate text-sm font-semibold text-foreground sm:text-base">
                {displayFullName(patient)}
              </span>
              <span className="whitespace-nowrap text-xs text-muted-foreground tabular-nums">
                {formatPatientAgeLabel(patient)} · {formatGenderShort(patient.gender)}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground tabular-nums">
              <CopyChip value={patient.uhid} />
              <span className="hidden sm:inline">
                {formatMobileDisplay(patient.mobile)}
              </span>
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {otherFamily.length > 0 && (
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="gap-1.5 rounded-full text-xs"
                >
                  <Users className="size-3.5 text-primary" />
                  <span className="tabular-nums">Family ({otherFamily.length})</span>
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-64 rounded-2xl p-1.5">
                <div className="px-2.5 py-1.5 text-xs text-muted-foreground tabular-nums">
                  Same mobile ({formatMobileDisplay(patient.mobile)})
                </div>
                {otherFamily.map((member) => (
                  <Button
                    key={member._id}
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => onOpenPatient(member._id)}
                    className="w-full justify-between rounded-xl px-2.5 font-normal"
                  >
                    <span className="truncate text-foreground">
                      {displayFullName(member)}
                    </span>
                    <span className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground tabular-nums">
                      <span>
                        {formatPatientAgeLabel(member)} ·{" "}
                        {formatGenderShort(member.gender)}
                      </span>
                      {member.duesPaise > 0 && (
                        <StatusDot tone="warn" label="" dotOnly />
                      )}
                    </span>
                  </Button>
                ))}
              </PopoverContent>
            </Popover>
          )}

          {patient.duesPaise > 0 && (
            <Button
              type="button"
              variant="warning"
              size="sm"
              disabled={isOffline}
              onClick={openDirectDueCollection}
              className="rounded-full"
            >
              <StatusDot tone="warn" label="" dotOnly />
              <span className="tabular-nums">
                Due {formatPaise(patient.duesPaise)}
              </span>
            </Button>
          )}

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Patient actions"
                className="rounded-full"
              >
                <MoreHorizontal className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="rounded-2xl">
              <DropdownMenuItem onSelect={onEditPatient}>
                Edit patient details
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem disabled={isOffline} onSelect={onStartRegister}>
                Register new patient
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </section>

      {/* Single-window 2-col fixed POS grid */}
      <div className="opd-pos-grid flex-1 gap-4 lg:h-full lg:min-h-0">
        {/* Left: Focused tabbed catalog card (zero giant vertical stack) */}
        <section className="opd-inset-card flex min-w-0 flex-col rounded-2xl lg:min-h-0">
          {/* Fixed search + single tab bar */}
          <div className="relative z-20 shrink-0 space-y-2.5 border-b border-glass-divider p-3">
            <div className="relative">
              <div className="opd-glass-search flex h-10 items-center gap-2.5 rounded-xl px-3.5 transition-all">
                <Search className="size-4 shrink-0 text-muted-foreground" />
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
                      ? "Loading catalog..."
                      : "Search consultations, tests, or packages..."
                  }
                  aria-label="Search consultation, test, or package"
                  disabled={isOffline || submitting}
                  className="h-full flex-1 border-0 bg-transparent px-0 text-sm shadow-none hover:border-transparent focus-visible:border-transparent focus-visible:bg-transparent focus-visible:shadow-none focus-visible:outline-none disabled:bg-transparent"
                />
                {serviceQuery ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => setServiceQuery("")}
                    aria-label="Clear catalog search"
                    className="rounded-full"
                  >
                    <X className="size-3.5" />
                  </Button>
                ) : (
                  <Kbd className="hidden border-0 bg-glass-track sm:inline-flex">
                    /
                  </Kbd>
                )}
              </div>

              <AnimatePresence>
                {serviceQuery.trim().length > 0 && !catalogLoading && (
                  <motion.div
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={ROW_TRANSITION}
                    className="opd-glass-popover absolute inset-x-0 top-full z-30 mt-1.5 flex max-h-80 flex-col overflow-hidden rounded-2xl border border-glass-border"
                  >
                    {serviceMatches.length === 0 ? (
                      <div className="px-4 py-3.5 text-sm text-muted-foreground">
                        No match for &ldquo;{serviceQuery.trim()}&rdquo;.
                      </div>
                    ) : (
                      <ScrollArea className="max-h-80">
                        <div className="divide-y divide-glass-divider">
                          {serviceMatches.map((opt, idx) => (
                            <Button
                              key={opt.key}
                              type="button"
                              variant="ghost"
                              onClick={() => addCatalogItem(opt)}
                              className={cn(
                                "flex h-auto w-full items-center justify-between gap-4 rounded-none px-4 py-2.5 text-left font-normal",
                                idx === serviceHighlight &&
                                  "bg-accent/75 hover:bg-accent/75"
                              )}
                            >
                              <div className="flex min-w-0 items-center gap-3">
                                <DepartmentIconChip
                                  department={
                                    opt.kind === "package"
                                      ? "package"
                                      : (opt.department ?? "opd")
                                  }
                                />
                                <div className="min-w-0">
                                  <div className="truncate text-sm font-medium text-foreground">
                                    {opt.name}
                                  </div>
                                  <div className="truncate text-xs text-muted-foreground">
                                    {opt.subtitle}
                                  </div>
                                </div>
                              </div>
                              <span className="shrink-0 text-sm font-semibold text-foreground tabular-nums">
                                {formatPaise(opt.pricePaise)}
                              </span>
                            </Button>
                          ))}
                        </div>
                      </ScrollArea>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <div className="opd-no-scrollbar max-w-full overflow-x-auto">
              <ToggleGroup
                type="single"
                size="sm"
                value={catalogTab}
                aria-label="Service category"
                onValueChange={(next) => {
                  if (next) setCatalogTab(next as CatalogTab);
                }}
              >
                <ToggleGroupItem value="popular">Popular</ToggleGroupItem>
                <ToggleGroupItem value="opd">
                  Consults ({consultOptions.length})
                </ToggleGroupItem>
                <ToggleGroupItem value="lab">
                  Lab ({labOptions.length})
                </ToggleGroupItem>
                <ToggleGroupItem value="imaging">
                  Imaging ({imagingOptions.length})
                </ToggleGroupItem>
                <ToggleGroupItem value="packages">
                  Packages ({packageOptions.length})
                </ToggleGroupItem>
                <ToggleGroupItem value="history" className="gap-1.5">
                  <span>History ({recentBills.length})</span>
                  {hasUnpaidRecentBill && (
                    <StatusDot tone="warn" label="" dotOnly />
                  )}
                </ToggleGroupItem>
              </ToggleGroup>
            </div>
          </div>

          {/* ScrollArea body: compact tile grid OR History */}
          <ScrollArea className="min-h-0 flex-1 rounded-b-2xl">
            <AnimatePresence mode="wait" initial={false}>
              {catalogTab === "history" ? (
                <motion.div
                  key="cat-history"
                  initial={{ opacity: 0.7 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0.7 }}
                  transition={ROW_TRANSITION}
                  className="px-4 py-2"
                >
                  <RecentBillsSection
                    hideHeading
                    recentBills={recentBills}
                    recentBillsStatus={recentBillsStatus}
                    reportSummaries={reportSummaries}
                    showAllBills={showAllBills}
                    setShowAllBills={setShowAllBills}
                    onLoadMoreBills={() => loadMoreBills(10)}
                    isOffline={isOffline}
                    onPrint={(billId) => {
                      setPrintHideDiscOverride(undefined);
                      setPrintPackageModeOverride(undefined);
                      setPrintBillId(billId);
                      setPrintModalOpen(true);
                    }}
                    onPrintSignedReports={(labNo) => {
                      setSignedReportLabNo(labNo);
                      setSignedReportOpen(true);
                    }}
                    onCollectDue={(bill) => setCollectDueTarget(bill)}
                    onRequestCancel={(bill) => {
                      setCancelTarget(bill);
                      setCancelReason("");
                      setCancelError(null);
                    }}
                  />
                </motion.div>
              ) : (
                <motion.div
                  key={`cat-${catalogTab}`}
                  initial={{ opacity: 0.7 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0.7 }}
                  transition={ROW_TRANSITION}
                  className="p-3"
                >
                  {catalogLoading ? (
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
                      {[0, 1, 2, 3, 4, 5].map((i) => (
                        <Skeleton key={i} className="h-18 rounded-xl" />
                      ))}
                    </div>
                  ) : activeCatalogItems.length === 0 ? (
                    <div className="py-12 text-center text-sm text-muted-foreground">
                      No active items in this category.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
                      {activeCatalogItems.map((opt) => {
                        const qty = qtyByKey.get(opt.key) ?? 0;
                        const active = qty > 0;
                        const dept =
                          opt.kind === "package"
                            ? "package"
                            : (opt.department ?? "opd");
                        const sub =
                          opt.kind === "package" &&
                          opt.includedCodes &&
                          opt.includedCodes.length > 0
                            ? `${opt.includedCodes.length} tests · ${opt.includedCodes.slice(0, 3).join(", ")}${opt.includedCodes.length > 3 ? "…" : ""}`
                            : opt.subtitle;

                        return (
                          <Button
                            key={opt.key}
                            type="button"
                            variant="ghost"
                            data-active={active}
                            disabled={isOffline || submitting}
                            onClick={() => addCatalogItem(opt)}
                            className="opd-glass-tile flex h-auto flex-col items-stretch justify-between gap-2 rounded-xl p-3 text-left font-normal hover:bg-transparent"
                          >
                            <div className="flex w-full items-start gap-2.5">
                              <DepartmentIconChip
                                department={dept}
                                className="size-8 rounded-lg"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="line-clamp-2 whitespace-normal text-sm leading-snug font-medium text-foreground">
                                  {opt.name}
                                </div>
                              </div>
                            </div>

                            <div className="flex w-full items-center justify-between gap-2">
                              <span className="truncate text-xs text-muted-foreground">
                                {sub}
                              </span>
                              <span className="flex shrink-0 items-center gap-1.5">
                                {active ? (
                                  <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-primary px-1.5 text-xs font-semibold text-primary-foreground tabular-nums">
                                    ×{qty}
                                  </span>
                                ) : (
                                  <>
                                    <span className="text-xs font-semibold text-foreground tabular-nums">
                                      {formatPaise(opt.pricePaise)}
                                    </span>
                                    <span className="inline-flex size-5 items-center justify-center rounded-full bg-glass-track text-primary">
                                      <Plus className="size-3" />
                                    </span>
                                  </>
                                )}
                              </span>
                            </div>
                          </Button>
                        );
                      })}
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </ScrollArea>
        </section>

        {/* Right: Full-height 3-zone fixed Bill card */}
        <div className="hidden lg:flex lg:h-full lg:min-h-0 lg:flex-col">
          <BillLedgerPane
            lines={lines}
            onClear={resetDraftBill}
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
            setPaymentMode={(next) => {
              setPaymentMode(next);
              setUpiConfirmed(false);
            }}
            paymentRef={paymentRef}
            setPaymentRef={setPaymentRef}
            upiConfig={
              facility
                ? {
                    upiVpa: facility.upiVpa,
                    upiPayeeName: facility.upiPayeeName,
                    upiMerchantMode: facility.upiMerchantMode,
                    upiMc: facility.upiMc,
                    hospitalName: facility.hospitalName,
                  }
                : undefined
            }
            upiConfirmed={upiConfirmed}
            setUpiConfirmed={setUpiConfirmed}
            patientUhid={patient.uhid}
            receivedInput={receivedInput}
            setReceivedInput={(val) => {
              setReceivedInput(val);
              setUpiConfirmed(false);
            }}
            setReceivedEdited={setReceivedEdited}
            discountPaise={discountPaise}
            netPaise={netPaise}
            receivedPaise={receivedPaise}
            duePaise={duePaise}
            error={error}
            submitting={submitting}
            saveState={billFeedback.state}
            isOffline={isOffline}
            onSaveAndPrint={() => void handleSaveAndPrint()}
          />
        </div>
      </div>

      {/* Mobile floating glass review bar */}
      <div
        data-tour="fd-bill-mobile"
        className="fixed right-3 bottom-3 left-3 z-30 lg:hidden"
      >
        <div className="opd-glass-pill mx-auto flex max-w-md items-center justify-between gap-3 rounded-2xl px-4 py-2.5">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground tabular-nums">
              <ReceiptText className="size-3.5" />
              <span>
                {lines.length} item{lines.length === 1 ? "" : "s"}
              </span>
            </div>
            <RupeeDisplay paise={netPaise} animate />
          </div>
          <Button onClick={() => setMobileBillOpen(true)}>
            {lines.length > 0 ? "Review bill" : "Open bill"}
          </Button>
        </div>
      </div>

      <Sheet open={mobileBillOpen} onOpenChange={setMobileBillOpen}>
        <SheetContent side="right" className="flex w-full max-w-md flex-col p-0">
          <SheetHeader className="flex-row items-center justify-between space-y-0 pr-14">
            <div className="flex items-baseline gap-2">
              <SheetTitle>Current bill</SheetTitle>
              {lines.length > 0 && (
                <span className="text-xs text-muted-foreground tabular-nums">
                  {lines.length}
                </span>
              )}
            </div>
            {lines.length > 0 && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={resetDraftBill}
              >
                Clear
              </Button>
            )}
          </SheetHeader>
          <BillLedgerPane
            inSheet
            lines={lines}
            onClear={resetDraftBill}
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
            setPaymentMode={(next) => {
              setPaymentMode(next);
              setUpiConfirmed(false);
            }}
            paymentRef={paymentRef}
            setPaymentRef={setPaymentRef}
            upiConfig={
              facility
                ? {
                    upiVpa: facility.upiVpa,
                    upiPayeeName: facility.upiPayeeName,
                    upiMerchantMode: facility.upiMerchantMode,
                    upiMc: facility.upiMc,
                    hospitalName: facility.hospitalName,
                  }
                : undefined
            }
            upiConfirmed={upiConfirmed}
            setUpiConfirmed={setUpiConfirmed}
            patientUhid={patient.uhid}
            receivedInput={receivedInput}
            setReceivedInput={(val) => {
              setReceivedInput(val);
              setUpiConfirmed(false);
            }}
            setReceivedEdited={setReceivedEdited}
            discountPaise={discountPaise}
            netPaise={netPaise}
            receivedPaise={receivedPaise}
            duePaise={duePaise}
            error={error}
            submitting={submitting}
            saveState={billFeedback.state}
            isOffline={isOffline}
            onSaveAndPrint={() => void handleSaveAndPrint()}
          />
        </SheetContent>
      </Sheet>

      <BillReceiptPrint
        bill={billToPrint ?? null}
        initialHideDiscount={printHideDiscOverride}
        initialPackagePrintMode={printPackageModeOverride}
        open={printModalOpen && billToPrint !== undefined && billToPrint !== null}
        onOpenChange={setPrintModalOpen}
      />

      {signedPacketForReceipt && signedPacketForReceipt.length > 0 && (
        <ReportPrintSheet
          order={signedPacketForReceipt[0].order}
          version={signedPacketForReceipt[0].latestVersion}
          originalSignedAt={signedPacketForReceipt[0].originalSignedAt}
          signedPacketOverride={signedPacketForReceipt.map((item) => ({
            order: item.order,
            version: item.latestVersion,
            originalSignedAt: item.originalSignedAt,
          }))}
          open={signedReportOpen}
          onOpenChange={(open) => {
            setSignedReportOpen(open);
            if (!open) setSignedReportLabNo(null);
          }}
        />
      )}

      <CollectDueDialog
        bill={collectDueTarget}
        isOffline={isOffline}
        onOpenChange={(open) => {
          if (!open) setCollectDueTarget(null);
        }}
        onCollected={(msg) => toast.success(msg)}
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
              {cancelling && <Loader2 className="size-4 animate-spin" />}
              {cancelling ? "Cancelling..." : "Cancel bill"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
