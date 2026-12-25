import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMutation } from "convex/react";
import {
  CheckCircle2,
  FlaskConical,
  Microscope,
  Search,
  SlidersHorizontal,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useNavigate, useSearchParams } from "react-router";
import { toast } from "sonner";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import {
  DEPARTMENT_LABELS,
  formatGenderShort,
  WORKLIST_DEPARTMENTS,
  type ServiceDepartmentValue,
} from "../../convex/lib/constants";
import { extractErrorMessage } from "../App";
import { ActionStateButton } from "../components/ActionStateButton";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { DatePickerPopover } from "../components/DatePickerPopover";
import { EmptyState } from "../components/EmptyState";
import { useIsOffline } from "../components/OfflineBanner";
import { OrderStageStatus } from "../components/OrderStageStatus";
import { Button } from "../components/ui/button";
import { Checkbox } from "../components/ui/checkbox";
import { Input } from "../components/ui/input";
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
import { StatusDot } from "../components/ui/status-dot";
import { ToggleGroup, ToggleGroupItem } from "../components/ui/toggle-group";
import { getIstBusinessDate } from "../lib/format";
import { DUR, EASE_CLINICAL, SPRING_THUMB } from "../lib/motion";
import { useSession } from "../lib/session";
import { shouldIgnoreShortcut } from "../lib/shortcuts";
import { useIstToday } from "../lib/useIstToday";
import { useStableQuery } from "../lib/useStableQuery";
import { cn } from "../lib/utils";
import { ResultEntryWorkspace } from "./ResultEntryPage";

type CaseFilterKey = "all" | "to_collect" | "to_sign" | "signed";

const VALID_FILTERS = new Set<string>([
  "all",
  "to_collect",
  "to_sign",
  "drafts_only",
  "signed",
]);

function getYesterdayIst(todayIst: string): string {
  const base = Date.parse(`${todayIst}T00:00:00+05:30`);
  return getIstBusinessDate(base - 24 * 60 * 60 * 1000);
}

export function WorklistPage() {
  const { user: me, canQuery } = useSession();
  const isOffline = useIsOffline();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const todayIst = useIstToday();
  const yesterdayIst = useMemo(() => getYesterdayIst(todayIst), [todayIst]);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const [businessDate, setBusinessDate] = useState(todayIst);
  const [includePriorOpen, setIncludePriorOpen] = useState(false);
  const [filter, setFilter] = useState<CaseFilterKey>(
    me.role === "lab" ? "to_collect" : me.role === "doctor" ? "to_sign" : "all"
  );
  const [draftsOnly, setDraftsOnly] = useState(false);
  const [showCancelled, setShowCancelled] = useState(false);
  const [departmentFilter, setDepartmentFilter] = useState<
    "all" | ServiceDepartmentValue
  >("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [filterOpen, setFilterOpen] = useState(false);
  const [selectedLabNo, setSelectedLabNo] = useState<string | null>(null);
  const [selectedOrderId, setSelectedOrderId] = useState<Id<"orders"> | null>(
    null
  );
  const [editorDirty, setEditorDirty] = useState(false);
  const [pendingAction, setPendingAction] = useState<(() => void) | null>(null);
  const [busyLabNo, setBusyLabNo] = useState<string | null>(null);
  const autoAdjustedRef = useRef(false);

  useEffect(() => {
    const filterParam = searchParams.get("filter");
    if (filterParam && VALID_FILTERS.has(filterParam)) {
      autoAdjustedRef.current = true;
      if (filterParam === "drafts_only") {
        setDraftsOnly(true);
      } else {
        setDraftsOnly(false);
        setFilter(filterParam as CaseFilterKey);
      }
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const deptArg = departmentFilter === "all" ? undefined : departmentFilter;
  const activeFilter = draftsOnly ? "drafts_only" : filter;
  const [debouncedSearch, setDebouncedSearch] = useState("");

  useEffect(() => {
    const id = window.setTimeout(() => setDebouncedSearch(searchTerm.trim()), 150);
    return () => window.clearTimeout(id);
  }, [searchTerm]);

  const {
    data,
    isLoadingInitial,
    isRefreshing,
  } = useStableQuery(
    api.orders.listCases,
    canQuery
      ? {
          businessDate,
          includePriorOpen,
          filter: activeFilter,
          department: deptArg,
          showCancelled,
          searchTerm: debouncedSearch.length >= 2 ? debouncedSearch : undefined,
        }
      : "skip"
  );

  const cases = data?.cases ?? [];
  const counts = data?.counts;
  const priorDayOpenCases = data?.priorDayOpenCases ?? 0;
  const loading = isLoadingInitial;
  const isSearching = searchTerm.trim().length >= 2;

  useEffect(() => {
    if (autoAdjustedRef.current || !counts || isSearching || draftsOnly) return;
    autoAdjustedRef.current = true;
    if (filter === "to_collect" && counts.toCollect === 0 && counts.all > 0) {
      setFilter("all");
    } else if (filter === "to_sign" && counts.toSign === 0 && counts.all > 0) {
      setFilter("all");
    }
  }, [counts, filter, isSearching, draftsOnly]);

  const collectLabSamples = useMutation(api.orders.collectLabSamples);
  const canCollectAll = me.role === "lab" || me.role === "admin";

  const runWithDiscardGuard = useCallback(
    (action: () => void) => {
      if (!editorDirty) {
        action();
        return;
      }
      setPendingAction(() => action);
    },
    [editorDirty]
  );

  useEffect(() => {
    if (loading || isRefreshing) return;
    if (cases.length === 0) {
      setSelectedLabNo(null);
      setSelectedOrderId(null);
      return;
    }

    const activeCase = cases.find((c) => c.labNo === selectedLabNo);
    if (activeCase) {
      if (
        !selectedOrderId ||
        !activeCase.orders.some((o) => o._id === selectedOrderId)
      ) {
        const firstActive =
          activeCase.orders.find((o) => o.status === "draft_entered") ??
          activeCase.orders.find((o) => o.status === "sample_collected") ??
          activeCase.orders.find((o) => o.status !== "cancelled") ??
          activeCase.orders[0];
        setSelectedOrderId(firstActive._id);
      }
      return;
    }

    const firstCase = cases[0];
    setSelectedLabNo(firstCase.labNo);
    const firstOrder =
      firstCase.orders.find((o) => o.status === "draft_entered") ??
      firstCase.orders.find((o) => o.status === "sample_collected") ??
      firstCase.orders.find((o) => o.status !== "cancelled") ??
      firstCase.orders[0];
    setSelectedOrderId(firstOrder._id);
  }, [cases, selectedLabNo, selectedOrderId, loading, isRefreshing]);

  const queueNavRef = useRef({
    cases,
    selectedLabNo,
    runWithDiscardGuard,
  });
  queueNavRef.current = { cases, selectedLabNo, runWithDiscardGuard };

  useEffect(() => {
    function handleKey(event: KeyboardEvent) {
      if (event.key === "/" && !shouldIgnoreShortcut(event)) {
        event.preventDefault();
        searchInputRef.current?.focus();
        return;
      }
      const key = event.key.toLowerCase();
      if (key !== "j" && key !== "k") return;
      if (shouldIgnoreShortcut(event) || filterOpen || pendingAction !== null) {
        return;
      }

      const {
        cases: list,
        selectedLabNo: currentLab,
        runWithDiscardGuard: guard,
      } = queueNavRef.current;
      if (list.length === 0) return;

      event.preventDefault();
      const idx = list.findIndex((c) => c.labNo === currentLab);
      const nextIdx =
        key === "j"
          ? idx === -1
            ? 0
            : Math.min(list.length - 1, idx + 1)
          : idx === -1
            ? 0
            : Math.max(0, idx - 1);
      const targetCase = list[nextIdx];
      if (!targetCase || targetCase.labNo === currentLab) return;
      const nextOrder =
        targetCase.orders.find((o) => o.status === "draft_entered") ??
        targetCase.orders.find((o) => o.status === "sample_collected") ??
        targetCase.orders.find((o) => o.status !== "cancelled") ??
        targetCase.orders[0];
      guard(() => {
        setSelectedLabNo(targetCase.labNo);
        setSelectedOrderId(nextOrder._id);
      });
    }

    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [filterOpen, pendingAction]);

  async function handleCollectCase(labNo: string) {
    if (isOffline) return;
    setBusyLabNo(labNo);
    try {
      const res = await collectLabSamples({ labNo });
      toast.success(
        `Collected ${res.collectedCount} sample${res.collectedCount === 1 ? "" : "s"} · ${labNo}`
      );
      if (filter === "to_collect") {
        setFilter("all");
      }
      setSelectedLabNo(labNo);
    } catch (err) {
      toast.error(extractErrorMessage(err, "Could not collect samples."));
    } finally {
      setBusyLabNo(null);
    }
  }

  const nextUnsignedTarget = useMemo(() => {
    if (!selectedOrderId) return null;
    const currentCase = cases.find((c) => c.labNo === selectedLabNo);
    if (currentCase) {
      const sibling = currentCase.orders.find(
        (o) =>
          o._id !== selectedOrderId &&
          o.status !== "signed_off" &&
          o.status !== "cancelled"
      );
      if (sibling) return { labNo: currentCase.labNo, orderId: sibling._id };
    }
    for (const c of cases) {
      if (c.labNo === selectedLabNo || c.isAllSigned || c.isAllCancelled) continue;
      const nextOrd = c.orders.find(
        (o) => o.status !== "signed_off" && o.status !== "cancelled"
      );
      if (nextOrd) return { labNo: c.labNo, orderId: nextOrd._id };
    }
    return null;
  }, [cases, selectedLabNo, selectedOrderId, loading, isRefreshing]);

  function handleSignedAndNext() {
    if (nextUnsignedTarget) {
      setSelectedLabNo(nextUnsignedTarget.labNo);
      setSelectedOrderId(nextUnsignedTarget.orderId);
    }
  }

  function handleSelectCase(c: (typeof cases)[number]) {
    const firstOrder =
      c.orders.find((o) => o.status === "draft_entered") ??
      c.orders.find((o) => o.status === "sample_collected") ??
      c.orders.find((o) => o.status !== "cancelled") ??
      c.orders[0];
    runWithDiscardGuard(() => {
      setSelectedLabNo(c.labNo);
      setSelectedOrderId(firstOrder._id);
      if (typeof window !== "undefined" && window.innerWidth < 1024) {
        navigate(`/result-entry?orderId=${firstOrder._id}`);
      }
    });
  }

  const dateLabel =
    businessDate === todayIst
      ? "Today"
      : businessDate === yesterdayIst
        ? "Yesterday"
        : (() => {
            try {
              const dt = new Date(`${businessDate}T12:00:00+05:30`);
              return new Intl.DateTimeFormat("en-IN", {
                day: "numeric",
                month: "short",
                year: "numeric",
                timeZone: "Asia/Kolkata",
              }).format(dt);
            } catch {
              return businessDate;
            }
          })();

  const extraFilterCount =
    (departmentFilter !== "all" ? 1 : 0) +
    (draftsOnly ? 1 : 0) +
    (showCancelled ? 1 : 0) +
    (businessDate !== todayIst ? 1 : 0);

  return (
    <div className="grid grid-cols-1 gap-4 lg:h-full lg:min-h-0 lg:grid-cols-[20rem_minmax(0,1fr)] xl:grid-cols-[21rem_minmax(0,1fr)]">
      <aside className="opd-inset-card flex flex-col overflow-hidden rounded-2xl lg:h-full lg:min-h-0">
        {/* Clean filter header */}
        <div className="space-y-3 border-b border-glass-divider px-4 py-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-baseline gap-2.5">
              <h1 className="text-2xl font-semibold tracking-tight text-foreground">
                Worklist
              </h1>
              <span className="text-xs font-medium text-muted-foreground">
                {dateLabel}
              </span>
            </div>

            <Popover open={filterOpen} onOpenChange={setFilterOpen}>
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  data-tour="wl-filter-btn"
                  aria-label="Filters"
                  className={cn(
                    "gap-1.5 rounded-full text-secondary-foreground",
                    extraFilterCount > 0 && "bg-accent/70 text-primary hover:bg-accent"
                  )}
                >
                  <SlidersHorizontal className="size-3.5" />
                  <span>Filter</span>
                  {extraFilterCount > 0 && (
                    <span className="inline-flex size-5 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground tabular-nums">
                      {extraFilterCount}
                    </span>
                  )}
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-72 space-y-3 p-3">
                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">Date</Label>
                  <div className="space-y-1.5">
                    <ToggleGroup
                      type="single"
                      size="sm"
                      aria-label="Date preset"
                      value={
                        businessDate === todayIst
                          ? "today"
                          : businessDate === yesterdayIst
                            ? "yesterday"
                            : ""
                      }
                      disabled={isSearching}
                      onValueChange={(next) => {
                        if (!next) return;
                        const target = next === "today" ? todayIst : yesterdayIst;
                        if (target === businessDate) return;
                        runWithDiscardGuard(() => setBusinessDate(target));
                      }}
                      className="w-full"
                    >
                      <ToggleGroupItem value="today" className="flex-1">
                        Today
                      </ToggleGroupItem>
                      <ToggleGroupItem value="yesterday" className="flex-1">
                        Yesterday
                      </ToggleGroupItem>
                    </ToggleGroup>
                    <DatePickerPopover
                      value={businessDate}
                      disabled={isSearching}
                      onChange={(next) => {
                        if (!next || next === businessDate) return;
                        runWithDiscardGuard(() => setBusinessDate(next));
                      }}
                      ariaLabel="Business date"
                      className="h-8 w-full px-2.5 text-xs"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label
                    htmlFor="worklist-dept"
                    className="text-xs text-muted-foreground"
                  >
                    Department
                  </Label>
                  <Select
                    value={departmentFilter}
                    disabled={isSearching}
                    onValueChange={(value) => {
                      runWithDiscardGuard(() =>
                        setDepartmentFilter(value as "all" | ServiceDepartmentValue)
                      );
                    }}
                  >
                    <SelectTrigger
                      id="worklist-dept"
                      className="bg-card/90 text-xs"
                    >
                      <SelectValue placeholder="All departments" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All departments</SelectItem>
                      {WORKLIST_DEPARTMENTS.map((dept) => (
                        <SelectItem key={dept} value={dept}>
                          {DEPARTMENT_LABELS[dept]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2 border-t border-glass-divider pt-2.5 text-xs">
                  <label className="flex cursor-pointer items-center gap-2 text-foreground">
                    <Checkbox
                      checked={draftsOnly}
                      onCheckedChange={(checked) => setDraftsOnly(checked === true)}
                    />
                    Drafts ready ({counts?.draftsOnly ?? 0})
                  </label>
                  <label className="flex cursor-pointer items-center gap-2 text-foreground">
                    <Checkbox
                      checked={showCancelled}
                      onCheckedChange={(checked) =>
                        setShowCancelled(checked === true)
                      }
                    />
                    Show cancelled ({counts?.cancelled ?? 0})
                  </label>
                </div>

                {extraFilterCount > 0 && (
                  <Button
                    type="button"
                    variant="link"
                    size="sm"
                    className="px-0 text-xs"
                    onClick={() => {
                      runWithDiscardGuard(() => {
                        setBusinessDate(todayIst);
                        setDepartmentFilter("all");
                        setDraftsOnly(false);
                        setShowCancelled(false);
                      });
                    }}
                  >
                    Reset filters
                  </Button>
                )}
              </PopoverContent>
            </Popover>
          </div>

          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              ref={searchInputRef}
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Lab No, UHID, name, test"
              aria-label="Search cases by Lab No, UHID, name, or test"
              className="border-transparent bg-muted/60 pl-8 shadow-none focus-visible:border-primary focus-visible:bg-card focus-visible:shadow-glass-xs"
            />
          </div>

          {!isSearching && priorDayOpenCases > 0 && !includePriorOpen && (
            <div className="flex items-center justify-between rounded-lg bg-warning-bg px-2.5 py-1.5 text-xs text-warning">
              <span className="tabular-nums">
                {priorDayOpenCases} open from earlier date{priorDayOpenCases === 1 ? "" : "s"}
              </span>
              <Button
                type="button"
                variant="link"
                size="sm"
                className="h-auto px-0 text-xs text-warning hover:text-warning"
                onClick={() => {
                  setIncludePriorOpen(true);
                  setFilter("all");
                }}
              >
                Show all
              </Button>
            </div>
          )}

          {includePriorOpen && (
            <div className="flex items-center justify-between rounded-lg bg-accent px-2.5 py-1.5 text-xs text-primary">
              <span>Showing all open cases</span>
              <Button
                type="button"
                variant="link"
                size="sm"
                className="h-auto px-0 text-xs"
                onClick={() => setIncludePriorOpen(false)}
              >
                Today only
              </Button>
            </div>
          )}

          <div className="opd-no-scrollbar max-w-full overflow-x-auto">
            <ToggleGroup
              type="single"
              size="sm"
              data-tour="wl-status-tabs"
              aria-label="Worklist filter"
              value={draftsOnly ? "" : filter}
              onValueChange={(val) => {
                if (!val) return;
                runWithDiscardGuard(() => {
                  setDraftsOnly(false);
                  setFilter(val as CaseFilterKey);
                });
              }}
              className="w-full"
            >
              <ToggleGroupItem value="all" className="flex-1 px-1.5 tabular-nums">
                All{counts ? ` ${counts.all}` : ""}
              </ToggleGroupItem>
              <ToggleGroupItem
                value="to_collect"
                className="flex-1 px-1.5 tabular-nums"
              >
                Collect{counts ? ` ${counts.toCollect}` : ""}
              </ToggleGroupItem>
              <ToggleGroupItem
                value="to_sign"
                className="flex-1 px-1.5 tabular-nums"
              >
                To sign{counts ? ` ${counts.toSign}` : ""}
              </ToggleGroupItem>
              <ToggleGroupItem
                value="signed"
                className="flex-1 px-1.5 tabular-nums"
              >
                Done{counts ? ` ${counts.signed}` : ""}
              </ToggleGroupItem>
            </ToggleGroup>
          </div>
        </div>

        <ScrollArea
          className={cn(
            "min-h-0 flex-1 transition-opacity duration-150",
            isRefreshing && "opacity-65"
          )}
        >
          {loading ? (
            <div className="space-y-3 p-4" aria-busy="true">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          ) : cases.length === 0 ? (
            <EmptyState
              icon={
                isSearching
                  ? Search
                  : filter === "signed"
                    ? CheckCircle2
                    : FlaskConical
              }
              title={
                isSearching
                  ? `No match for "${searchTerm.trim()}"`
                  : counts && counts.all === 0
                    ? `No cases for ${dateLabel}`
                    : filter === "to_collect"
                      ? "All samples collected"
                      : filter === "signed"
                        ? "No signed cases"
                        : "Nothing here"
              }
              description={
                !isSearching && counts && counts.all === 0 && businessDate === todayIst
                  ? "Orders billed today appear here automatically."
                  : undefined
              }
              action={
                !isSearching && counts && counts.all > 0 && (filter !== "all" || draftsOnly) ? (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setDraftsOnly(false);
                      setFilter("all");
                    }}
                  >
                    Show all ({counts.all})
                  </Button>
                ) : !isSearching && counts && counts.all === 0 ? (
                  <div className="flex flex-wrap justify-center gap-2">
                    {priorDayOpenCases > 0 && !includePriorOpen && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setIncludePriorOpen(true);
                          setFilter("all");
                        }}
                      >
                        Open backlog ({priorDayOpenCases})
                      </Button>
                    )}
                    {businessDate === todayIst && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setBusinessDate(yesterdayIst)}
                      >
                        View Yesterday
                      </Button>
                    )}
                  </div>
                ) : undefined
              }
            />
          ) : (
            <ul className="divide-y divide-border/50">
              <AnimatePresence initial={false}>
                {cases.map((c) => {
                  const active = c.labNo === selectedLabNo;
                  const hasOnlyDirect = c.orders.every(
                    (o) =>
                      o.status === "cancelled" ||
                      o.department === "radiology" ||
                      o.department === "procedure"
                  );

                  return (
                    <motion.li
                      key={c.labNo}
                      layout="position"
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: DUR.micro, ease: EASE_CLINICAL }}
                      className={cn(
                        "group relative overflow-hidden px-3.5 py-2.5 transition-colors duration-150",
                        active ? "bg-accent/70" : "hover:bg-hover/60"
                      )}
                    >
                      {active && (
                        <motion.span
                          layoutId="worklist-active-bar"
                          transition={SPRING_THUMB}
                          aria-hidden="true"
                          className="absolute inset-y-0 left-0 w-0.5 bg-primary"
                        />
                      )}

                      <div className="flex items-start justify-between gap-2">
                        <Button
                          type="button"
                          variant="ghost"
                          onClick={() => handleSelectCase(c)}
                          className="flex h-auto min-w-0 flex-1 flex-col items-stretch gap-1 rounded-sm p-0 text-left font-normal hover:bg-transparent"
                        >
                          <span className="flex items-center justify-between gap-2">
                            <span className="truncate text-sm font-medium text-foreground">
                              {c.patientSnapshot.fullName}
                            </span>
                            <span className="opd-mono shrink-0 text-xs text-muted-foreground">
                              {c.labNo.replace(/^LAB-\d{8}-/, "#")}
                            </span>
                          </span>

                          <span className="flex items-center justify-between gap-2 text-xs">
                            <span className="truncate text-muted-foreground tabular-nums">
                              {c.patientSnapshot.ageLabel} ·{" "}
                              {formatGenderShort(c.patientSnapshot.gender)} ·{" "}
                              {c.orders
                                .map((o) => o.serviceCode)
                                .slice(0, 2)
                                .join(", ")}
                              {c.orders.length > 2 ? ` +${c.orders.length - 2}` : ""}
                            </span>
                            {c.isAllCancelled ? (
                              <StatusDot tone="crit" label="Cancelled" />
                            ) : (
                              <OrderStageStatus
                                total={c.totalActive}
                                pendingSample={c.pendingCount}
                                sampleCollected={c.collectedCount}
                                draft={c.draftCount}
                                signed={c.signedCount}
                                hasOnlyDirectOrders={hasOnlyDirect}
                              />
                            )}
                          </span>
                        </Button>
                      </div>

                      {canCollectAll && c.pendingCount > 0 && !c.isAllCancelled && (
                        <div className="mt-1.5 flex justify-end">
                          <ActionStateButton
                            type="button"
                            variant="outline"
                            size="sm"
                            data-tour="wl-collect-btn"
                            state={busyLabNo === c.labNo ? "loading" : "idle"}
                            idleIcon={FlaskConical}
                            loadingLabel="Saving"
                            disabled={isOffline}
                            onClick={() => void handleCollectCase(c.labNo)}
                          >
                            Collect ({c.pendingCount})
                          </ActionStateButton>
                        </div>
                      )}
                    </motion.li>
                  );
                })}
              </AnimatePresence>
            </ul>
          )}
        </ScrollArea>
        <div className="hidden h-8 shrink-0 items-center justify-between border-t border-glass-divider px-3.5 text-xs text-muted-foreground tabular-nums lg:flex">
          <span>{cases.length} cases</span>
          <span>J/K to move</span>
        </div>
      </aside>

      <section className="hidden min-h-0 min-w-0 flex-col lg:flex lg:h-full">
        {selectedOrderId ? (
          <ResultEntryWorkspace
            key={selectedOrderId}
            orderId={selectedOrderId}
            embedded
            onSelectOrder={(nextId) => setSelectedOrderId(nextId)}
            hasNextOrder={Boolean(nextUnsignedTarget)}
            onSignedAndNext={handleSignedAndNext}
            onDirtyChange={setEditorDirty}
          />
        ) : (
          <div className="flex flex-1 items-center justify-center p-10">
            <EmptyState icon={Microscope} title="Select a case" />
          </div>
        )}
      </section>

      <ConfirmDialog
        open={pendingAction !== null}
        title="Discard edits?"
        description="Unsaved changes will be lost."
        confirmLabel="Discard"
        cancelLabel="Stay"
        destructive
        onCancel={() => setPendingAction(null)}
        onConfirm={() => {
          const run = pendingAction;
          setPendingAction(null);
          setEditorDirty(false);
          run?.();
        }}
      />
    </div>
  );
}
