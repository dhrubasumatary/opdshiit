import { formatPaise, getInitials } from "../lib/format";
import { Button } from "./ui/button";
import { StatusDot } from "./ui/status-dot";

export type PatientStripData = {
  name: string;
  ageLabel: string;
  sex: string;
  uhid: string;
  mobile?: string;
  duesPaise: number;
};

/**
 * Shared patient identity bar used across Front Desk, Worklist, and Result Entry.
 */
export function PatientStrip({
  patient,
  onDueClick,
  actions,
}: {
  patient: PatientStripData;
  onDueClick?: () => void;
  actions?: React.ReactNode;
}) {
  return (
    <section
      aria-label="Active patient summary"
      className="shrink-0 border-b border-border bg-ledger"
    >
      <div className="flex min-h-14 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-l-2 border-l-primary px-6 py-2">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-semibold text-primary">
            {getInitials(patient.name)}
          </div>
          <div className="min-w-0">
            <div className="truncate text-base font-semibold leading-5 text-foreground">
              {patient.name}
            </div>
            <div className="flex flex-wrap items-center gap-x-2 text-xs text-secondary-foreground">
              <span className="tabular-nums">
                {patient.ageLabel} · {patient.sex}
              </span>
              <span aria-hidden="true" className="text-border-hover">
                ·
              </span>
              <span className="opd-mono whitespace-nowrap">{patient.uhid}</span>
              {patient.mobile && (
                <>
                  <span aria-hidden="true" className="text-border-hover">
                    ·
                  </span>
                  <span className="whitespace-nowrap tabular-nums">
                    {patient.mobile}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {patient.duesPaise > 0 ? (
            onDueClick ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onDueClick}
                className="border-warning-border bg-warning-bg text-warning hover:bg-warning-hover hover:text-warning"
              >
                <StatusDot tone="warn" label="" dotOnly />
                <span className="tabular-nums">
                  Due {formatPaise(patient.duesPaise)}
                </span>
              </Button>
            ) : (
              <span className="inline-flex h-8 items-center gap-1.5 rounded-md border border-warning-border bg-warning-bg px-3 text-xs font-medium text-warning tabular-nums">
                <StatusDot tone="warn" label="" dotOnly />
                Due {formatPaise(patient.duesPaise)}
              </span>
            )
          ) : (
            <StatusDot
              tone="ok"
              label="No dues"
              className="px-1 text-muted-foreground"
            />
          )}
          {actions}
        </div>
      </div>
    </section>
  );
}
