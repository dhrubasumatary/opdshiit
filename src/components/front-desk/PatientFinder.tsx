import { Search, UserPlus } from "lucide-react";
import type { Doc, Id } from "../../../convex/_generated/dataModel";
import {
  formatGenderShort,
  formatPatientAgeLabel,
} from "../../../convex/lib/constants";
import { formatPaise, getInitials } from "../../lib/format";
import { cn } from "../../lib/utils";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Skeleton } from "../ui/skeleton";
import { StatusDot } from "../ui/status-dot";
import { displayFullName } from "./types";

export function PatientFinder({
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
  isOffline,
  onOpenPatient,
  onStartRegister,
}: {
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
  isOffline: boolean;
  onOpenPatient: (id: Id<"patients">) => void;
  onStartRegister: () => void;
}) {
  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 px-6 py-8">
      <div className="space-y-1">
        <h1 className="text-xl font-semibold text-foreground">Front desk</h1>
        <p className="text-sm text-muted-foreground">
          Find an existing patient by mobile, name, or UHID — or register a new one.
        </p>
      </div>

      <div className="flex flex-col gap-2.5 sm:flex-row">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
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
              } else if (e.key === "Enter" && displayedPatients[highlightIndex]) {
                e.preventDefault();
                onOpenPatient(displayedPatients[highlightIndex]._id);
              }
            }}
            placeholder="Find patient by mobile, name, or UHID"
            aria-label="Search patient by mobile, name, or UHID"
            className="h-10 pl-9"
          />
        </div>
        <Button size="lg" onClick={onStartRegister} disabled={isOffline}>
          <UserPlus className="size-4" strokeWidth={1.6} />
          New patient
        </Button>
      </div>

      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-medium text-secondary-foreground">
            {isSearchingPatients ? "Search results" : "Recent patients"}
          </h2>
          {displayedPatients.length > 0 && (
            <span className="text-xs text-muted-foreground">
              Click or press Enter to open
            </span>
          )}
        </div>

        <div className="divide-y divide-border border-y border-border">
          {patientsLoading ? (
            <div className="space-y-3 py-4" aria-busy="true">
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
            </div>
          ) : displayedPatients.length === 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-3 py-8 text-sm text-muted-foreground">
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
              <Button
                key={pt._id}
                type="button"
                variant="ghost"
                onClick={() => onOpenPatient(pt._id)}
                className={cn(
                  "flex h-auto w-full items-center justify-between gap-4 rounded-none px-3 py-3 text-left font-normal",
                  index === highlightIndex && "bg-accent hover:bg-accent"
                )}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold text-secondary-foreground">
                    {getInitials(displayFullName(pt))}
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-foreground">
                      {displayFullName(pt)}
                    </div>
                    <div className="text-xs text-muted-foreground tabular-nums">
                      {formatPatientAgeLabel(pt)} · {formatGenderShort(pt.gender)}{" "}
                      · {pt.mobile}
                    </div>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-3 text-xs">
                  <span className="opd-mono whitespace-nowrap text-secondary-foreground">
                    {pt.uhid}
                  </span>
                  {pt.duesPaise > 0 && (
                    <StatusDot
                      tone="warn"
                      label={`Due ${formatPaise(pt.duesPaise)}`}
                      className="font-medium tabular-nums"
                    />
                  )}
                </div>
              </Button>
            ))
          )}
        </div>

        {!isSearchingPatients && recentStatus === "CanLoadMore" && (
          <div className="pt-2">
            <Button variant="outline" size="sm" onClick={onLoadMoreRecent}>
              Load more
            </Button>
          </div>
        )}
      </section>
    </div>
  );
}
