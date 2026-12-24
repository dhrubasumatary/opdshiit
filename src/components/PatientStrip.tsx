import { formatPaise } from "../lib/format";

export type PatientStripData = {
  name: string;
  ageLabel: string;
  sex: string;
  uhid: string;
  mobile?: string;
  duesPaise: number;
};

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

/**
 * Mineral & Paper patient identity bar shared across standalone patient/result screens.
 */
export function PatientStrip({
  patient,
  onDueClick,
  compact = false,
}: {
  patient: PatientStripData;
  onDueClick?: () => void;
  compact?: boolean;
}) {
  return (
    <section
      aria-label="Active patient summary"
      className="border-b border-[#E8E5DF] bg-[#FCFBFA]"
    >
      <div
        className={
          compact
            ? "flex min-h-[56px] flex-wrap items-center justify-between gap-x-4 gap-y-1.5 border-l-[3px] border-l-[#1F5C58] px-5 py-2.5"
            : "flex min-h-[60px] flex-wrap items-center justify-between gap-x-6 gap-y-1.5 border-l-[3px] border-l-[#1F5C58] px-6 py-2.5"
        }
      >
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-[#EDF4F3] text-[11px] font-semibold tracking-wide text-[#1F5C58]">
            {initialsFor(patient.name)}
          </div>
          <div className="min-w-0">
            <div className="truncate text-[15px] leading-5 font-semibold text-[#1C1917]">
              {patient.name}
            </div>
            <div className="flex flex-wrap items-center gap-x-2 text-[12px] leading-4 text-[#57534E]">
              <span className="tabular-nums">
                {patient.ageLabel} · {patient.sex}
              </span>
              <span aria-hidden="true" className="text-[#CFCBC3]">
                ·
              </span>
              <span className="opd-mono text-[11px] text-[#57534E] whitespace-nowrap">
                {patient.uhid}
              </span>
              {patient.mobile && (
                <>
                  <span aria-hidden="true" className="text-[#CFCBC3]">
                    ·
                  </span>
                  <span className="tabular-nums whitespace-nowrap">
                    {patient.mobile}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="shrink-0">
          {patient.duesPaise > 0 ? (
            onDueClick ? (
              <button
                type="button"
                onClick={onDueClick}
                className="inline-flex items-center gap-1.5 rounded-[5px] border border-[#EAD6B4] bg-[#FAF3E6] px-2.5 py-1 tabular-nums text-[12px] font-medium text-[#7C4A03] transition-colors duration-[130ms] hover:bg-[#F5EBD7] cursor-pointer"
              >
                <span className="size-[6px] rounded-full bg-[#7C4A03]" />
                Due {formatPaise(patient.duesPaise)}
              </button>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-[5px] border border-[#EAD6B4] bg-[#FAF3E6] px-2.5 py-1 tabular-nums text-[12px] font-medium text-[#7C4A03]">
                <span className="size-[6px] rounded-full bg-[#7C4A03]" />
                Due {formatPaise(patient.duesPaise)}
              </span>
            )
          ) : (
            <span className="inline-flex items-center gap-1.5 tabular-nums text-[12px] text-[#6B655E]">
              <span className="size-[6px] rounded-full bg-[#275A44]" />
              No dues
            </span>
          )}
        </div>
      </div>
    </section>
  );
}
