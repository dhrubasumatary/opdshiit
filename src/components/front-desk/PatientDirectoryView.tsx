import { useEffect, useMemo, useRef, useState } from "react";
import { usePaginatedQuery, useQuery } from "convex/react";
import {
  CalendarDays,
  ChevronRight,
  CornerDownLeft,
  Loader2,
  ReceiptText,
  Search,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useSearchParams } from "react-router";
import { api } from "../../../convex/_generated/api";
import type { Doc, Id } from "../../../convex/_generated/dataModel";
import {
  formatGenderShort,
  formatPatientAgeLabel,
} from "../../../convex/lib/constants";
import { formatIstDateTime, formatPaise, getIstBusinessDate } from "../../lib/format";
import { ROW_TRANSITION } from "../../lib/motion";
import { useSession } from "../../lib/session";
import { shouldIgnoreShortcut } from "../../lib/shortcuts";
import { useIstToday } from "../../lib/useIstToday";
import { useStableQuery } from "../../lib/useStableQuery";
import { cn } from "../../lib/utils";
import { DatePickerPopover } from "../DatePickerPopover";
import { EmptyState } from "../EmptyState";
import { Avatar } from "../ui/avatar";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Kbd } from "../ui/kbd";
import { ScrollArea } from "../ui/scroll-area";
import { Skeleton } from "../ui/skeleton";
import { StatusDot } from "../ui/status-dot";
import { ToggleGroup, ToggleGroupItem } from "../ui/toggle-group";
import { classifyOmnibarInput, formatMobileDisplay } from "./omnibar";
import { displayFullName } from "./types";

type DirectoryTab = "today" | "yesterday" | "day_before" | "custom" | "all" | "dues";

type SearchOption =
  | { kind: "patient"; id: Id<"patients">; patient: Doc<"patients"> }
  | { kind: "create"; nameHint: string; mobileHint: string; label: string };

function shiftIstDate(baseIsoDate: string, deltaDays: number): string {
  const baseMs = Date.parse(`${baseIsoDate}T00:00:00+05:30`);
  return getIstBusinessDate(baseMs + deltaDays * 24 * 60 * 60 * 1000);
}

function formatShortChipDate(isoDate: string): string {
  try {
    const dt = new Date(`${isoDate}T12:00:00+05:30`);
    return new Intl.DateTimeFormat("en-IN", {
      day: "numeric",
      month: "short",
      timeZone: "Asia/Kolkata",
    }).format(dt);
  } catch {
    return isoDate;
  }
}

function formatFullHeadingDate(isoDate: string): string {
  try {
    const dt = new Date(`${isoDate}T12:00:00+05:30`);
    return new Intl.DateTimeFormat("en-IN", {
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "Asia/Kolkata",
    }).format(dt);
  } catch {
    return isoDate;
  }
}

function formatTimeOnly(ts: number): string {
  try {
    return new Intl.DateTimeFormat("en-IN", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
      timeZone: "Asia/Kolkata",
    }).format(new Date(ts));
  } catch {
    return "";
  }
}

function RowSkeletons() {
  return (
    <div className="divide-y divide-glass-divider">
      {[0, 1, 2, 3, 4].map((i) => (
        <div key={i} className="flex h-16 items-center justify-between gap-4 px-5">
          <div className="flex items-center gap-3.5">
            <Skeleton className="size-8 rounded-full" />
            <div className="space-y-1.5">
              <Skeleton className="h-3.5 w-36" />
              <Skeleton className="h-3 w-52" />
            </div>
          </div>
          <Skeleton className="h-4 w-16" />
        </div>
      ))}
    </div>
  );
}

/**
 * Single-window fixed-viewport Front Desk directory.
 * Floating search popover never shoves rows down; overlay ScrollArea hides
 * scrollbar thumbs until actively scrolling; pinned footer keeps counts visible.
 */
export function PatientDirectoryView({
  searchTerm,
  setSearchTerm,
  searchResults,
  searchLoading,
  isOffline,
  pendingDuesCount,
  pendingDuesCapped = false,
  onOpenPatient,
  onOpenRegister,
  onCollectDue,
}: {
  searchTerm: string;
  setSearchTerm: (term: string) => void;
  searchResults: Doc<"patients">[] | undefined;
  searchLoading: boolean;
  isOffline: boolean;
  pendingDuesCount?: number;
  pendingDuesCapped?: boolean;
  onOpenPatient: (id: Id<"patients">, message?: string) => void;
  onOpenRegister: (nameHint: string, mobileHint: string) => void;
  onCollectDue: (bill: Doc<"bills">) => void;
}) {
  const { canQuery } = useSession();
  const [searchParams, setSearchParams] = useSearchParams();
  const todayIst = useIstToday();
  const yesterdayIst = useMemo(() => shiftIstDate(todayIst, -1), [todayIst]);
  const dayBeforeIst = useMemo(() => shiftIstDate(todayIst, -2), [todayIst]);

  const facility = useQuery(api.facility.get, canQuery ? {} : "skip");
  const dateCounts = useQuery(
    api.patients.getRecentDateCounts,
    canQuery ? { dates: [todayIst, yesterdayIst, dayBeforeIst] } : "skip"
  );

  const [tab, setTab] = useState<DirectoryTab>("today");
  const [customDate, setCustomDate] = useState<string>(yesterdayIst);
  const [highlightIndex, setHighlightIndex] = useState(0);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const tabParam = searchParams.get("tab");
    if (tabParam === "dues" || tabParam === "yesterday" || tabParam === "today" || tabParam === "all") {
      setTab(tabParam);
      const next = new URLSearchParams(searchParams);
      next.delete("tab");
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const activeDate =
    tab === "today"
      ? todayIst
      : tab === "yesterday"
        ? yesterdayIst
        : tab === "day_before"
          ? dayBeforeIst
          : customDate;

  const isDateTab =
    tab === "today" ||
    tab === "yesterday" ||
    tab === "day_before" ||
    tab === "custom";

  const {
    data: activity,
    isLoadingInitial: activityLoadingInitial,
    isRefreshing: activityRefreshing,
  } = useStableQuery(
    api.patients.listActivityByDate,
    canQuery && isDateTab ? { businessDate: activeDate } : "skip"
  );

  const {
    results: allPatients,
    status: allStatus,
    loadMore: loadMoreAll,
  } = usePaginatedQuery(
    api.patients.listRecent,
    canQuery && tab === "all" ? {} : "skip",
    { initialNumItems: 20 }
  );

  const {
    results: dueBills,
    status: duesStatus,
    loadMore: loadMoreDues,
  } = usePaginatedQuery(
    api.collection.listPendingDues,
    canQuery && tab === "dues" ? {} : "skip",
    { initialNumItems: 20 }
  );

  useEffect(() => {
    function handleSlash(event: KeyboardEvent) {
      if (event.key !== "/" || shouldIgnoreShortcut(event)) return;
      event.preventDefault();
      searchInputRef.current?.focus();
    }
    window.addEventListener("keydown", handleSlash);
    return () => window.removeEventListener("keydown", handleSlash);
  }, []);

  const classified = useMemo(
    () => classifyOmnibarInput(searchTerm),
    [searchTerm]
  );
  const isSearching = classified.trimmed.length >= 2;
  const resolvedSearch = isSearching ? searchResults ?? [] : [];

  const createAction = useMemo<Extract<SearchOption, { kind: "create" }> | null>(() => {
    if (isOffline) return null;
    if (classified.kind === "name") {
      return {
        kind: "create",
        nameHint: classified.trimmed,
        mobileHint: "",
        label: `Add "${classified.trimmed}" as new patient`,
      };
    }
    if (classified.kind === "mobile") {
      return {
        kind: "create",
        nameHint: "",
        mobileHint: classified.normalizedMobile,
        label: `Add new family member on ${formatMobileDisplay(classified.normalizedMobile)}`,
      };
    }
    return null;
  }, [classified, isOffline]);

  const searchOptions = useMemo<SearchOption[]>(() => {
    const pts: SearchOption[] = resolvedSearch.map((p) => ({
      kind: "patient",
      id: p._id,
      patient: p,
    }));
    if (createAction) pts.push(createAction);
    return pts;
  }, [resolvedSearch, createAction]);

  useEffect(() => {
    setHighlightIndex(0);
  }, [searchTerm, searchOptions.length]);

  const mobileCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of resolvedSearch) {
      map.set(p.mobile, (map.get(p.mobile) ?? 0) + 1);
    }
    return map;
  }, [resolvedSearch]);

  const todayCount = dateCounts?.[todayIst];
  const yesterdayCount = dateCounts?.[yesterdayIst];
  const dayBeforeCount = dateCounts?.[dayBeforeIst];
  const hasDues = pendingDuesCount !== undefined && pendingDuesCount > 0;
  const clinicName = facility?.hospitalName ?? "Outpatient & Diagnostics";

  return (
    <div className="flex w-full flex-1 flex-col gap-3 lg:h-full lg:min-h-0">
      {/* Compact Header (44px) */}
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-baseline gap-2.5">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Front desk
          </h1>
          <span className="hidden truncate text-xs text-muted-foreground sm:inline">
            {clinicName}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {hasDues && (
            <Button
              type="button"
              variant="warning"
              size="sm"
              onClick={() => setTab("dues")}
              className="h-9 rounded-xl px-3 text-xs font-medium"
            >
              <StatusDot tone="warn" label="" dotOnly />
              <span className="tabular-nums">
                {pendingDuesCount}
                {pendingDuesCapped ? "+" : ""} due
              </span>
            </Button>
          )}
          <Button
            type="button"
            data-tour="fd-new-patient"
            disabled={isOffline}
            onClick={() => onOpenRegister("", "")}
          >
            <UserPlus className="size-4" />
            New patient
          </Button>
        </div>
      </header>

      {/* Floating glass search bar with overlay popover (never pushes directory down) */}
      <div className="relative z-20 shrink-0">
        <div
          data-tour="fd-search"
          className="opd-glass-search flex h-11 items-center gap-3 rounded-2xl px-4 transition-all"
        >
          {searchLoading && isSearching ? (
            <Loader2 className="size-4 shrink-0 animate-spin text-primary" />
          ) : (
            <Search className="size-4 shrink-0 text-muted-foreground" />
          )}
          <Input
            ref={searchInputRef}
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape" && searchTerm) {
                e.preventDefault();
                setSearchTerm("");
                return;
              }
              if (
                (e.ctrlKey || e.metaKey) &&
                e.key === "Enter" &&
                createAction
              ) {
                e.preventDefault();
                onOpenRegister(createAction.nameHint, createAction.mobileHint);
                return;
              }
              if (!isSearching || searchOptions.length === 0) return;
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setHighlightIndex((i) =>
                  Math.min(searchOptions.length - 1, i + 1)
                );
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setHighlightIndex((i) => Math.max(0, i - 1));
              } else if (e.key === "Enter") {
                const picked = searchOptions[highlightIndex];
                if (!picked) return;
                e.preventDefault();
                if (picked.kind === "patient") {
                  onOpenPatient(picked.id);
                } else {
                  onOpenRegister(picked.nameHint, picked.mobileHint);
                }
              }
            }}
            placeholder="Search patient by name, mobile, or UHID..."
            aria-label="Search patient by name, mobile, or UHID"
            className="h-full flex-1 border-0 bg-transparent px-0 text-sm shadow-none placeholder:text-muted-foreground hover:border-transparent focus-visible:border-transparent focus-visible:bg-transparent focus-visible:shadow-none focus-visible:outline-none disabled:bg-transparent"
          />
          {searchTerm ? (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={() => {
                setSearchTerm("");
                searchInputRef.current?.focus();
              }}
              aria-label="Clear search"
              className="rounded-full"
            >
              <X className="size-4" />
            </Button>
          ) : (
            <Kbd className="hidden border-0 bg-glass-track sm:inline-flex">
              /
            </Kbd>
          )}
        </div>

        <AnimatePresence>
          {classified.trimmed.length > 0 && (
            <motion.div
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={ROW_TRANSITION}
              className="opd-glass-popover absolute inset-x-0 top-full z-30 mt-1.5 flex max-h-96 flex-col overflow-hidden rounded-2xl border border-glass-border"
            >
              {classified.kind === "short" ? (
                <div className="px-4 py-3.5 text-sm text-muted-foreground">
                  Type at least 2 characters to search or add a new patient.
                </div>
              ) : classified.kind === "partial_mobile" ? (
                <div className="px-4 py-3.5 text-sm text-muted-foreground">
                  Enter all 10 digits to check family records or add a patient.
                </div>
              ) : searchLoading && resolvedSearch.length === 0 ? (
                <div className="space-y-2 p-3">
                  <Skeleton className="h-12 w-full rounded-xl" />
                  <Skeleton className="h-12 w-full rounded-xl" />
                </div>
              ) : (
                <ScrollArea className="max-h-96">
                  <div
                    className={cn(
                      "divide-y divide-glass-divider transition-opacity duration-150",
                      searchLoading && "opacity-70"
                    )}
                  >
                    {classified.kind === "mobile" && resolvedSearch.length > 0 && (
                      <div className="flex items-center justify-between bg-subtle/60 px-4 py-2 text-xs text-muted-foreground">
                        <span className="inline-flex items-center gap-1.5 font-medium text-foreground tabular-nums">
                          <Users className="size-3.5 text-primary" />
                          Family on {formatMobileDisplay(classified.normalizedMobile)}
                        </span>
                        <span className="tabular-nums">
                          {resolvedSearch.length} registered
                        </span>
                      </div>
                    )}

                    {resolvedSearch.map((pt, idx) => {
                      const active = idx === highlightIndex;
                      const shared =
                        classified.kind === "name" &&
                        (mobileCounts.get(pt.mobile) ?? 0) > 1;
                      return (
                        <Button
                          key={pt._id}
                          type="button"
                          variant="ghost"
                          onMouseEnter={() => setHighlightIndex(idx)}
                          onClick={() => onOpenPatient(pt._id)}
                          className={cn(
                            "flex h-auto w-full items-center justify-between gap-3 rounded-none px-4 py-3 text-left font-normal",
                            active && "bg-accent/70 hover:bg-accent/70"
                          )}
                        >
                          <span className="flex min-w-0 items-center gap-3">
                            <Avatar
                              name={displayFullName(pt)}
                              fallback="PT"
                              tone="accent"
                            />
                            <span className="min-w-0">
                              <span className="flex items-center gap-2">
                                <span className="truncate text-sm font-semibold text-foreground">
                                  {displayFullName(pt)}
                                </span>
                                {shared && (
                                  <span className="rounded-full bg-accent px-2 py-0.5 text-xs text-primary">
                                    Family
                                  </span>
                                )}
                              </span>
                              <span className="block text-xs text-muted-foreground tabular-nums">
                                {formatPatientAgeLabel(pt)} ·{" "}
                                {formatGenderShort(pt.gender)} ·{" "}
                                {formatMobileDisplay(pt.mobile)}
                              </span>
                            </span>
                          </span>

                          <span className="flex shrink-0 items-center gap-2.5 text-xs">
                            {pt.duesPaise > 0 && (
                              <span className="whitespace-nowrap font-medium text-warning tabular-nums">
                                Due {formatPaise(pt.duesPaise)}
                              </span>
                            )}
                            <span className="opd-mono hidden text-muted-foreground sm:inline">
                              {pt.uhid}
                            </span>
                            {active ? (
                              <CornerDownLeft className="size-3.5 text-primary" />
                            ) : (
                              <ChevronRight className="size-4 text-muted-foreground" />
                            )}
                          </span>
                        </Button>
                      );
                    })}

                    {resolvedSearch.length === 0 && !createAction && (
                      <div className="px-4 py-5 text-center text-sm text-muted-foreground">
                        {classified.kind === "uhid"
                          ? `No patient found with UHID ${classified.upper}.`
                          : "No matching patient found."}
                      </div>
                    )}

                    {createAction && (
                      <Button
                        type="button"
                        variant="ghost"
                        onMouseEnter={() => setHighlightIndex(resolvedSearch.length)}
                        onClick={() =>
                          onOpenRegister(
                            createAction.nameHint,
                            createAction.mobileHint
                          )
                        }
                        className={cn(
                          "flex h-auto w-full items-center justify-between gap-3 rounded-none px-4 py-3 text-left font-normal",
                          highlightIndex === resolvedSearch.length &&
                            "bg-accent/70 hover:bg-accent/70"
                        )}
                      >
                        <span className="flex min-w-0 items-center gap-3">
                          <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-xl bg-accent text-primary">
                            <UserPlus className="size-4" />
                          </span>
                          <span className="truncate text-sm font-medium text-foreground">
                            {createAction.label}
                          </span>
                        </span>
                        <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                      </Button>
                    )}
                  </div>
                </ScrollArea>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Single Tab + Date Picker + Inline Stats row */}
      <div
        data-tour="fd-date-tabs"
        className="flex shrink-0 flex-wrap items-center justify-between gap-2.5"
      >
        <div className="flex max-w-full flex-wrap items-center gap-2">
          <div className="opd-no-scrollbar max-w-full overflow-x-auto">
            <ToggleGroup
              type="single"
              size="sm"
              value={tab === "custom" ? "" : tab}
              aria-label="Patient list view"
              onValueChange={(next) => {
                if (next) setTab(next as DirectoryTab);
              }}
            >
              <ToggleGroupItem value="today" className="tabular-nums">
                Today{todayCount !== undefined ? ` (${todayCount})` : ""}
              </ToggleGroupItem>
              <ToggleGroupItem value="yesterday" className="tabular-nums">
                Yesterday
                {yesterdayCount !== undefined ? ` (${yesterdayCount})` : ""}
              </ToggleGroupItem>
              <ToggleGroupItem value="day_before" className="tabular-nums">
                {formatShortChipDate(dayBeforeIst)}
                {dayBeforeCount !== undefined ? ` (${dayBeforeCount})` : ""}
              </ToggleGroupItem>
              <ToggleGroupItem value="all">All</ToggleGroupItem>
              <ToggleGroupItem value="dues" className="tabular-nums">
                Dues{hasDues ? ` (${pendingDuesCount}${pendingDuesCapped ? "+" : ""})` : ""}
              </ToggleGroupItem>
            </ToggleGroup>
          </div>

          <DatePickerPopover
            value={isDateTab ? activeDate : customDate}
            onChange={(nextDate) => {
              if (nextDate === todayIst) setTab("today");
              else if (nextDate === yesterdayIst) setTab("yesterday");
              else if (nextDate === dayBeforeIst) setTab("day_before");
              else {
                setCustomDate(nextDate);
                setTab("custom");
              }
            }}
            ariaLabel="Jump to date"
            className={cn(
              "h-8 rounded-full border-0 bg-card px-3 text-xs shadow-glass-xs hover:bg-hover",
              tab === "custom" && "ring-1 ring-primary/40 text-primary"
            )}
          />
        </div>

        <div className="hidden min-h-4 items-center gap-2 text-xs text-muted-foreground tabular-nums md:flex">
          {isDateTab && activity && (
            <>
              <span>
                {activity.patientCount}{" "}
                {activity.patientCount === 1 ? "patient" : "patients"}
              </span>
              {activity.billCount > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-foreground">
                    {formatPaise(activity.totalBilledPaise)}
                  </span>
                </>
              )}
              {activity.dueCount > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-warning">
                    {activity.dueCount} due
                  </span>
                </>
              )}
            </>
          )}
        </div>
      </div>

      {/* Fixed-frame inset card with overlay ScrollArea & pinned footer */}
      <div className="opd-inset-card flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl">
        <AnimatePresence mode="wait" initial={false}>
          {isDateTab ? (
            <motion.div
              key={`dir-date-${activeDate}`}
              initial={{ opacity: 0.7 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0.7 }}
              transition={ROW_TRANSITION}
              className="flex min-h-0 flex-1 flex-col"
            >
              <ScrollArea className="min-h-0 flex-1">
                {activityLoadingInitial ? (
                  <RowSkeletons />
                ) : !activity || activity.visits.length === 0 ? (
                  <EmptyState
                    icon={CalendarDays}
                    title={
                      tab === "today"
                        ? "No patients yet today"
                        : `No patients on ${formatShortChipDate(activeDate)}`
                    }
                    description={
                      tab === "today" && (yesterdayCount ?? 0) > 0
                        ? `Yesterday has ${yesterdayCount} ${yesterdayCount === 1 ? "patient" : "patients"} recorded.`
                        : "Register a new patient or pick another date above."
                    }
                    action={
                      <div className="flex flex-wrap items-center justify-center gap-2">
                        {tab === "today" && (yesterdayCount ?? 0) > 0 && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setTab("yesterday")}
                          >
                            Show yesterday ({yesterdayCount})
                          </Button>
                        )}
                        <Button
                          type="button"
                          variant={
                            tab === "today" && (yesterdayCount ?? 0) > 0
                              ? "ghost"
                              : "outline"
                          }
                          size="sm"
                          disabled={isOffline}
                          onClick={() => onOpenRegister("", "")}
                        >
                          <UserPlus className="size-3.5" />
                          New patient
                        </Button>
                      </div>
                    }
                    className="py-16"
                  />
                ) : (
                  <div
                    className={cn(
                      "divide-y divide-glass-divider transition-opacity duration-150",
                      activityRefreshing && "opacity-65"
                    )}
                  >
                    {activity.visits.map((row) => (
                      <Button
                        key={row.patientId}
                        type="button"
                        variant="ghost"
                        onClick={() => onOpenPatient(row.patientId)}
                        className="flex h-auto w-full items-center justify-between gap-4 rounded-none px-5 py-3 text-left font-normal hover:bg-hover/40"
                      >
                        <div className="flex min-w-0 items-center gap-3.5">
                          <Avatar
                            name={row.fullName}
                            fallback="PT"
                            tone="accent"
                          />
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <span className="truncate text-sm font-semibold text-foreground">
                                {row.fullName}
                              </span>
                              <span className="text-xs text-muted-foreground tabular-nums">
                                {row.ageLabel} · {formatGenderShort(row.gender)}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground tabular-nums">
                              <span className="max-w-xs truncate">
                                {row.itemsSummary}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>{formatTimeOnly(row.lastActivityAt)}</span>
                              <span className="opd-mono hidden sm:inline">
                                · {row.uhid}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-3">
                          <div className="text-right">
                            {row.billCount > 0 ? (
                              <>
                                <div className="text-sm font-semibold text-foreground tabular-nums">
                                  {formatPaise(row.totalBilledPaise)}
                                </div>
                                {row.dayDuePaise > 0 ? (
                                  <div className="text-xs font-medium text-warning tabular-nums">
                                    Due {formatPaise(row.dayDuePaise)}
                                  </div>
                                ) : row.patientDuesPaise > 0 ? (
                                  <div className="text-xs font-medium text-warning tabular-nums">
                                    Total due {formatPaise(row.patientDuesPaise)}
                                  </div>
                                ) : (
                                  <div className="text-xs text-success">Paid</div>
                                )}
                              </>
                            ) : (
                              <span className="rounded-full bg-accent px-2.5 py-0.5 text-xs font-medium text-primary">
                                New
                              </span>
                            )}
                          </div>
                          <ChevronRight className="size-4 text-muted-foreground" />
                        </div>
                      </Button>
                    ))}
                  </div>
                )}
              </ScrollArea>

              <div className="flex h-10 shrink-0 items-center justify-between border-t border-glass-divider px-5 text-xs text-muted-foreground tabular-nums">
                <span>
                  {formatFullHeadingDate(activeDate)}
                  {activity ? ` · ${activity.patientCount} shown` : ""}
                </span>
                <span>{activityRefreshing ? "Updating..." : "Live"}</span>
              </div>
            </motion.div>
          ) : tab === "all" ? (
            <motion.div
              key="dir-all"
              initial={{ opacity: 0.7 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0.7 }}
              transition={ROW_TRANSITION}
              className="flex min-h-0 flex-1 flex-col"
            >
              <ScrollArea className="min-h-0 flex-1">
                {allStatus === "LoadingFirstPage" ? (
                  <RowSkeletons />
                ) : allPatients.length === 0 ? (
                  <EmptyState
                    icon={Users}
                    title="No patients registered yet"
                    action={
                      <Button
                        type="button"
                        size="sm"
                        disabled={isOffline}
                        onClick={() => onOpenRegister("", "")}
                      >
                        <UserPlus className="size-3.5" />
                        New patient
                      </Button>
                    }
                    className="py-16"
                  />
                ) : (
                  <div className="divide-y divide-glass-divider">
                    {allPatients.map((pt) => (
                      <Button
                        key={pt._id}
                        type="button"
                        variant="ghost"
                        onClick={() => onOpenPatient(pt._id)}
                        className="flex h-auto w-full items-center justify-between gap-4 rounded-none px-5 py-3 text-left font-normal hover:bg-hover/40"
                      >
                        <div className="flex min-w-0 items-center gap-3.5">
                          <Avatar
                            name={displayFullName(pt)}
                            fallback="PT"
                            tone="accent"
                          />
                          <div className="min-w-0 space-y-0.5">
                            <div className="truncate text-sm font-semibold text-foreground">
                              {displayFullName(pt)}
                            </div>
                            <div className="text-xs text-muted-foreground tabular-nums">
                              {formatPatientAgeLabel(pt)} ·{" "}
                              {formatGenderShort(pt.gender)} ·{" "}
                              {formatMobileDisplay(pt.mobile)}
                              <span className="hidden sm:inline">
                                {" · Registered "}
                                {formatShortChipDate(pt.registeredDate)}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-3 text-xs">
                          {pt.duesPaise > 0 && (
                            <span className="font-medium text-warning tabular-nums">
                              Due {formatPaise(pt.duesPaise)}
                            </span>
                          )}
                          <span className="opd-mono hidden text-muted-foreground sm:inline">
                            {pt.uhid}
                          </span>
                          <ChevronRight className="size-4 text-muted-foreground" />
                        </div>
                      </Button>
                    ))}
                  </div>
                )}
              </ScrollArea>

              <div className="flex h-10 shrink-0 items-center justify-between border-t border-glass-divider px-5 text-xs text-muted-foreground tabular-nums">
                <span>Showing {allPatients.length} registered</span>
                {allStatus === "CanLoadMore" && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => loadMoreAll(20)}
                  >
                    Load more
                  </Button>
                )}
              </div>
            </motion.div>
          ) : (
            <motion.div
              key="dir-dues"
              initial={{ opacity: 0.7 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0.7 }}
              transition={ROW_TRANSITION}
              className="flex min-h-0 flex-1 flex-col"
            >
              <ScrollArea className="min-h-0 flex-1">
                {duesStatus === "LoadingFirstPage" ? (
                  <RowSkeletons />
                ) : dueBills.length === 0 ? (
                  <EmptyState
                    icon={ReceiptText}
                    title="No pending dues"
                    description="All bills are settled."
                    className="py-16"
                  />
                ) : (
                  <div className="divide-y divide-glass-divider">
                    {dueBills.map((bill) => (
                      <div
                        key={bill._id}
                        className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 transition-colors hover:bg-hover/30"
                      >
                        <Button
                          type="button"
                          variant="ghost"
                          onClick={() => onOpenPatient(bill.patientId)}
                          className="h-auto min-w-0 flex-1 justify-start gap-3.5 px-0 text-left font-normal hover:bg-transparent"
                        >
                          <Avatar
                            name={bill.patientSnapshot.fullName}
                            fallback="PT"
                            tone="accent"
                          />
                          <div className="min-w-0 space-y-0.5">
                            <div className="truncate text-sm font-semibold text-foreground">
                              {bill.patientSnapshot.fullName}
                            </div>
                            <div className="text-xs text-muted-foreground tabular-nums">
                              <span className="opd-mono">{bill.billNo}</span>
                              {" · "}
                              {formatIstDateTime(bill.createdAt)}
                              {" · "}
                              {formatMobileDisplay(bill.patientSnapshot.mobile)}
                            </div>
                          </div>
                        </Button>

                        <div className="flex shrink-0 items-center gap-3">
                          <div className="text-right">
                            <div className="text-sm font-semibold text-warning tabular-nums">
                              Due {formatPaise(bill.duePaise)}
                            </div>
                            <div className="text-xs text-muted-foreground tabular-nums">
                              of {formatPaise(bill.netPaise)}
                            </div>
                          </div>
                          <Button
                            type="button"
                            variant="warning"
                            size="sm"
                            disabled={isOffline}
                            onClick={() => onCollectDue(bill)}
                          >
                            Collect
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </ScrollArea>

              <div className="flex h-10 shrink-0 items-center justify-between border-t border-glass-divider px-5 text-xs text-muted-foreground tabular-nums">
                <span>Showing {dueBills.length} unpaid</span>
                {duesStatus === "CanLoadMore" && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => loadMoreDues(20)}
                  >
                    Load more
                  </Button>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
