import { formatPaise } from "../lib/format";

export type PatientStripData = {
  name: string;
  ageLabel: string;
  sex: string;
  uhid: string;
  duesPaise: number;
};

/**
 * Signature element defined in DESIGN.md.
 * Renders identical left-to-right patient identity on every patient screen:
 * Name, age/sex, UHID, and dues (amber for any dues > ₹0.00).
 */
export function PatientStrip({ patient }: { patient: PatientStripData }) {
  return (
    <section
      aria-label="Active patient summary"
      className="sticky top-[48px] z-20 border-b border-[#DCE2E6] bg-white"
    >
      <div className="mx-auto flex min-h-[48px] max-w-[760px] flex-wrap items-center justify-between gap-x-6 gap-y-1.5 border-l-[3px] border-l-[#0B5D6B] px-5 py-2.5">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
          <span className="text-[16px] leading-[22px] font-semibold text-[#111C21]">
            {patient.name}
          </span>
          <span className="tabular-nums text-[14px] text-[#43535B]">
            {patient.ageLabel} / {patient.sex}
          </span>
          <span className="tabular-nums text-[14px] text-[#43535B]">
            {patient.uhid}
          </span>
        </div>

        <div>
          {patient.duesPaise > 0 ? (
            <span className="inline-flex items-center rounded-[4px] border border-[#F2CFA0] bg-[#FEF6EA] px-2 py-0.5 tabular-nums text-[14px] font-medium text-[#9A3D08]">
              Due {formatPaise(patient.duesPaise)}
            </span>
          ) : (
            <span className="tabular-nums text-[14px] text-[#64747C]">
              Dues {formatPaise(0)}
            </span>
          )}
        </div>
      </div>
    </section>
  );
}
