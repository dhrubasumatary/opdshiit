import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, usePaginatedQuery, useQuery } from "convex/react";
import { Search } from "lucide-react";
import { useNavigate } from "react-router";
import { api } from "../../convex/_generated/api";
import type { Doc, Id } from "../../convex/_generated/dataModel";
import {
  DEPARTMENT_LABELS,
  formatGenderShort,
  ORDER_STATUS_LABELS,
  WORKLIST_DEPARTMENTS,
  type ServiceDepartmentValue,
} from "../../convex/lib/constants";
import { extractErrorMessage } from "../App";
import { useIsOffline } from "../components/OfflineBanner";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { SegmentedControl } from "../components/ui/segmented-control";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../components/ui/select";
import { StatusDot } from "../components/ui/status-dot";
import { getIstBusinessDate } from "../lib/format";
import { useIstToday } from "../lib/useIstToday";
import { cn } from "../lib/utils";
import { orderStatusTone, ResultEntryWorkspace } from "./ResultEntryPage";

type BucketKey = "now" | "waiting" | "done";

function getYesterdayIst(todayIst: string): string {
  const base = Date.parse(`${todayIst}T00:00:00+05:30`);
  return getIstBusinessDate(base - 24 * 60 * 60 * 1000);
}

function bucketForOrder(order: Doc<"orders">): BucketKey {
  if (order.status === "pending_sample") return "waiting";
  if (order.status === "signed_off" || order.status === "cancelled") {
    return "done";
  }
  return "now";
}

export function WorklistPage() {
  const me = useQuery(api.users.me);
  const isOffline = useIsOffline();
  const navigate = useNavigate();
  const todayIst = useIstToday();
  const yesterdayIst = useMemo(() => getYesterdayIst(todayIst), [todayIst]);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const [businessDate, setBusinessDate] = useState(todayIst);
  const [bucket, setBucket] = useState<BucketKey>("now");
  const [bucketInitialized, setBucketInitialized] = useState(false);
  const [departmentFilter, setDepartmentFilter] = useState<
    "all" | ServiceDepartmentValue
  >("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedOrderId, setSelectedOrderId] = useState<Id<"orders"> | null>(
    null
  );
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{
    kind: "success" | "error";
    text: string;
    nonce: number;
  } | null>(null);

  // Sensible default bucket per role: lab starts on Waiting (pending samples), doctor & admin on Now.
  useEffect(() => {
    if (!me || bucketInitialized) return;
    if (me.role === "lab") {
      setBucket("waiting");
    } else {
      setBucket("now");
    }
    setBucketInitialized(true);
  }, [me, bucketInitialized]);

  const trimmedSearch = searchTerm.trim();
  const isSearching = trimmedSearch.length >= 2;

  const {
    results: pagedOrders,
    status: listStatus,
    loadMore,
  } = usePaginatedQuery(
    api.orders.listWorklist,
    bucketInitialized && !isSearching
      ? {
          businessDate,
          department:
            departmentFilter === "all" ? undefined : departmentFilter,
        }
      : "skip",
    { initialNumItems: 50 }
  );

  const searchResults = useQuery(
    api.orders.searchWorklist,
    bucketInitialized && isSearching
      ? { term: trimmedSearch, businessDate }
      : "skip"
  );

  const collectSample = useMutation(api.orders.collectSample);
  const canCollectAll = me?.role === "lab" || me?.role === "admin";
  const isDoctor = me?.role === "doctor";

  function canStartOrder(order: Doc<"orders">): boolean {
    if (canCollectAll) return true;
    return (
      isDoctor &&
      (order.department === "radiology" || order.department === "procedure")
    );
  }

  const allOrders = isSearching ? searchResults ?? [] : pagedOrders;

  const counts = useMemo(() => {
    let now = 0;
    let waiting = 0;
    let done = 0;
    for (const order of allOrders) {
      const b = bucketForOrder(order);
      if (b === "now") now += 1;
      else if (b === "waiting") waiting += 1;
      else done += 1;
    }
    return { now, waiting, done };
  }, [allOrders]);

  const visibleOrders = useMemo(() => {
    if (isSearching) return allOrders;
    return allOrders.filter((order) => bucketForOrder(order) === bucket);
  }, [allOrders, bucket, isSearching]);

  // Keep a valid active order selected in the desktop split pane.
  useEffect(() => {
    if (visibleOrders.length === 0) {
      setSelectedOrderId(null);
      return;
    }
    if (
      selectedOrderId &&
      visibleOrders.some((o) => o._id === selectedOrderId)
    ) {
      return;
    }
    setSelectedOrderId(visibleOrders[0]._id);
  }, [visibleOrders, selectedOrderId]);

  // Keyboard shortcuts: Cmd/Ctrl+K or opd:focus-search -> focus search; Alt+J/K (or J/K outside inputs) -> step queue.
  const queueNavRef = useRef({ visibleOrders, selectedOrderId });
  queueNavRef.current = { visibleOrders, selectedOrderId };

  useEffect(() => {
    function focusSearch() {
      searchInputRef.current?.focus();
    }
    function handleKey(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        focusSearch();
        return;
      }

      const key = event.key.toLowerCase();
      if (key !== "j" && key !== "k") return;

      const target = event.target as HTMLElement | null;
      const inEditable =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT" ||
        Boolean(target?.isContentEditable);

      if (!event.altKey && inEditable) return;

      const { visibleOrders: list, selectedOrderId: current } =
        queueNavRef.current;
      if (list.length === 0) return;

      event.preventDefault();
      const idx = list.findIndex((o) => o._id === current);
      if (key === "j") {
        const nextIdx = idx === -1 ? 0 : Math.min(list.length - 1, idx + 1);
        setSelectedOrderId(list[nextIdx]._id);
      } else {
        const prevIdx = idx === -1 ? 0 : Math.max(0, idx - 1);
        setSelectedOrderId(list[prevIdx]._id);
      }
    }

    window.addEventListener("keydown", handleKey);
    window.addEventListener("opd:focus-search", focusSearch);
    return () => {
      window.removeEventListener("keydown", handleKey);
      window.removeEventListener("opd:focus-search", focusSearch);
    };
  }, []);

  async function handleCollectOne(
    event: React.MouseEvent,
    order: Doc<"orders">
  ) {
    event.stopPropagation();
    if (isOffline) return;
    setNotice(null);
    setBusyOrderId(order._id);
    try {
      await collectSample({
        orderId: order._id,
        expectedVersion: order.version,
      });
      setNotice({
        kind: "success",
        text:
          order.department === "radiology" || order.department === "procedure"
            ? `Started ${order.serviceCode} (${order.labNo}).`
            : `Collected ${order.serviceCode} (${order.labNo}).`,
        nonce: Date.now(),
      });
      setSelectedOrderId(order._id);
    } catch (err) {
      setNotice({
        kind: "error",
        text: extractErrorMessage(err, "Could not collect sample."),
        nonce: Date.now(),
      });
    } finally {
      setBusyOrderId(null);
    }
  }

  function nextOrderIdAfter(currentId: Id<"orders"> | null): Id<"orders"> | null {
    if (!currentId) return null;
    const nowList = allOrders.filter(
      (o) =>
        o._id !== currentId &&
        (o.status === "sample_collected" || o.status === "draft_entered")
    );
    return nowList[0]?._id ?? null;
  }

  const nextAfterSelected = nextOrderIdAfter(selectedOrderId);

  function handleSignedAndNext() {
    if (nextAfterSelected) {
      setSelectedOrderId(nextAfterSelected);
    }
  }

  function handleRowSelect(orderId: Id<"orders">) {
    setSelectedOrderId(orderId);
    if (typeof window !== "undefined" && window.innerWidth < 1024) {
      navigate(`/result-entry?orderId=${orderId}`);
    }
  }

  const loading =
    !bucketInitialized ||
    (isSearching
      ? searchResults === undefined
      : listStatus === "LoadingFirstPage");

  return (
    <div className="grid h-full min-h-0 grid-cols-1 lg:grid-cols-[360px_minmax(0,1fr)]">
      {/* Left 360px Queue Pane */}
      <aside className="flex min-h-0 flex-col border-r border-[#E8E5DF] bg-[#F8F7F4]">
        <div className="space-y-3 border-b border-[#E8E5DF] px-4 py-4">
          <div className="flex items-center justify-between gap-2">
            <h1 className="text-[18px] leading-6 font-semibold text-[#1C1917]">
              Worklist
            </h1>
            <Select
              value={departmentFilter}
              disabled={isSearching}
              onValueChange={(value) =>
                setDepartmentFilter(value as "all" | ServiceDepartmentValue)
              }
            >
              <SelectTrigger
                className="h-7 w-[140px] border-[#E8E5DF] bg-white px-2 text-[12px]"
                aria-label="Filter by department"
              >
                <SelectValue placeholder="All depts" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All depts</SelectItem>
                {WORKLIST_DEPARTMENTS.map((dept) => (
                  <SelectItem key={dept} value={dept}>
                    {DEPARTMENT_LABELS[dept]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <SegmentedControl
            ariaLabel="Worklist bucket"
            size="sm"
            fullWidth
            value={bucket}
            onChange={(val) => {
              setBucket(val);
              setSearchTerm("");
            }}
            options={[
              { value: "now", label: "Now", count: counts.now },
              { value: "waiting", label: "Waiting", count: counts.waiting },
              { value: "done", label: "Done", count: counts.done },
            ]}
          />

          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-[#6B655E]"
              strokeWidth={1.6}
            />
            <Input
              ref={searchInputRef}
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Lab No, UHID, name, or test"
              aria-label="Search orders by Lab No, UHID, name, or test"
              className="h-8 bg-white pl-8 text-[13px]"
            />
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={isSearching}
              onClick={() => setBusinessDate(todayIst)}
              className={cn(
                "rounded-[5px] px-2 py-1 text-[12px] font-medium transition-colors cursor-pointer disabled:opacity-50",
                businessDate === todayIst
                  ? "bg-white text-[#1C1917] shadow-[0_1px_2px_rgba(28,25,23,0.06)]"
                  : "text-[#57534E] hover:text-[#1C1917]"
              )}
            >
              Today
            </button>
            <button
              type="button"
              disabled={isSearching}
              onClick={() => setBusinessDate(yesterdayIst)}
              className={cn(
                "rounded-[5px] px-2 py-1 text-[12px] font-medium transition-colors cursor-pointer disabled:opacity-50",
                businessDate === yesterdayIst
                  ? "bg-white text-[#1C1917] shadow-[0_1px_2px_rgba(28,25,23,0.06)]"
                  : "text-[#57534E] hover:text-[#1C1917]"
              )}
            >
              Yesterday
            </button>
            <Input
              type="date"
              value={businessDate}
              disabled={isSearching}
              onChange={(e) => {
                if (e.target.value) setBusinessDate(e.target.value);
              }}
              aria-label="Business date (IST)"
              className="ml-auto h-7 w-[138px] bg-white px-2 tabular-nums text-[12px]"
            />
          </div>
        </div>

        {notice && (
          <div
            key={notice.nonce}
            role={notice.kind === "error" ? "alert" : "status"}
            className={cn(
              "border-b border-[#E8E5DF] px-4 py-2 text-[12px]",
              notice.kind === "error"
                ? "bg-[#FAEDEC] text-[#8E2420]"
                : "bg-[#ECF4F0] text-[#275A44]"
            )}
          >
            {notice.text}
          </div>
        )}

        {/* Compact 2-line queue rows */}
        <div className="min-h-0 flex-1 overflow-y-auto bg-white">
          {loading ? (
            <div className="space-y-2.5 p-4" aria-busy="true">
              <div className="opd-skel h-12 w-full" />
              <div className="opd-skel h-12 w-full" />
              <div className="opd-skel h-12 w-full" />
            </div>
          ) : visibleOrders.length === 0 ? (
            <div className="px-5 py-10 text-center text-[13px] text-[#6B655E]">
              {isSearching
                ? `No orders matching "${trimmedSearch}".`
                : bucket === "now"
                  ? "No collected or draft orders right now."
                  : bucket === "waiting"
                    ? "No orders waiting for sample collection."
                    : "No completed or cancelled orders for this date."}
            </div>
          ) : (
            <div className="divide-y divide-[#E8E5DF]">
              {visibleOrders.map((order) => {
                const active = order._id === selectedOrderId;
                return (
                  <div
                    key={order._id}
                    role="button"
                    tabIndex={0}
                    onClick={() => handleRowSelect(order._id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        handleRowSelect(order._id);
                      }
                    }}
                    className={cn(
                      "relative flex flex-col gap-1 px-4 py-3 text-left transition-colors duration-[120ms] cursor-pointer",
                      active
                        ? "bg-[#EDF4F3]"
                        : "bg-white hover:bg-[#F5F3EF]"
                    )}
                  >
                    {active && (
                      <span
                        aria-hidden="true"
                        className="absolute top-0 bottom-0 left-0 w-[2.5px] bg-[#1F5C58]"
                      />
                    )}

                    {/* Line 1: Patient + Age/Sex + Status dot */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0 truncate text-[13px] font-medium text-[#1C1917]">
                        {order.patientSnapshot.fullName}
                        <span className="ml-1.5 font-normal tabular-nums text-[#6B655E]">
                          {order.patientSnapshot.ageLabel} ·{" "}
                          {formatGenderShort(order.patientSnapshot.gender)}
                        </span>
                      </div>
                      <StatusDot
                        tone={orderStatusTone(order.status)}
                        label={ORDER_STATUS_LABELS[order.status]}
                        className="shrink-0 text-[11px]"
                      />
                    </div>

                    {/* Line 2: Service + Lab No + inline Collect button */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0 truncate text-[12px] text-[#57534E]">
                        <span>{order.serviceName}</span>
                        <span className="opd-mono ml-1.5 text-[11px] text-[#6B655E]">
                          {order.labNo}
                        </span>
                      </div>

                      {order.status === "pending_sample" &&
                        canStartOrder(order) && (
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-6 shrink-0 px-2 text-[11px]"
                            disabled={isOffline || busyOrderId === order._id}
                            onClick={(e) => void handleCollectOne(e, order)}
                          >
                            {busyOrderId === order._id
                              ? "..."
                              : order.department === "radiology" ||
                                  order.department === "procedure"
                                ? "Start"
                                : "Collect"}
                          </Button>
                        )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {!isSearching && listStatus === "CanLoadMore" && (
            <div className="flex justify-center border-t border-[#E8E5DF] py-3">
              <Button variant="outline" size="sm" onClick={() => loadMore(50)}>
                Load more
              </Button>
            </div>
          )}
        </div>
      </aside>

      {/* Right Live Editor / Sign-Off Pane (desktop split master-detail) */}
      <section className="hidden min-h-0 min-w-0 flex-col bg-white lg:flex">
        {selectedOrderId ? (
          <ResultEntryWorkspace
            orderId={selectedOrderId}
            embedded
            onSelectOrder={(nextId) => setSelectedOrderId(nextId)}
            hasNextOrder={Boolean(nextAfterSelected)}
            onSignedAndNext={handleSignedAndNext}
          />
        ) : (
          <div className="flex flex-1 items-center justify-center p-10 text-center text-[14px] text-[#6B655E]">
            Select an order on the left to enter results or sign off.
          </div>
        )}
      </section>
    </div>
  );
}
