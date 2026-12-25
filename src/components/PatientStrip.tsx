import { formatPaise } from "../lib/format";
import { CopyChip } from "./ActionStateButton";
import { Avatar } from "./ui/avatar";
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
 * Clean iOS-style frosted patient summary strip that floats smoothly over
 * scrolling content without trapping inner scrollbars.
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
      className="opd-inset-card flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 rounded-2xl px-4 py-3 sm:px-5"
    >
      <div className="flex min-w-0 items-center gap-3">
        <Avatar name={patient.name} fallback="PT" tone="accent" />
        <div className="min-w-0 space-y-0.5">
          <div className="truncate text-base font-semibold leading-5 text-foreground">
            {patient.name}
          </div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
            <span className="whitespace-nowrap tabular-nums">
              {patient.ageLabel} · {patient.sex}
            </span>
            <CopyChip value={patient.uhid} />
            {patient.mobile && (
              <span className="whitespace-nowrap tabular-nums">
                {patient.mobile}
              </span>
            )}
          </div>
        </div>
      </div>

      {(patient.duesPaise > 0 || actions) && (
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {patient.duesPaise > 0 &&
            (onDueClick ? (
              <Button
                type="button"
                variant="warning"
                size="sm"
                onClick={onDueClick}
                className="rounded-full"
              >
                <StatusDot tone="warn" label="" dotOnly />
                <span className="tabular-nums">
                  Due {formatPaise(patient.duesPaise)}
                </span>
              </Button>
            ) : (
              <span className="inline-flex h-8 items-center gap-1.5 rounded-full border border-warning-border bg-warning-bg px-3 text-xs font-medium text-warning tabular-nums">
                <StatusDot tone="warn" label="" dotOnly />
                Due {formatPaise(patient.duesPaise)}
              </span>
            ))}
          {actions}
        </div>
      )}
    </section>
  );
}
