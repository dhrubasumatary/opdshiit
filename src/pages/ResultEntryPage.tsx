import { useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";

export function ResultEntryPage() {
  const ctx = useQuery(api.users.getScreenContext, { screen: "resultEntry" });

  return (
    <div className="mx-auto max-w-[760px] space-y-4 pt-2">
      <h1 className="text-[20px] leading-[28px] font-semibold text-[#111C21]">
        Result entry
      </h1>

      {ctx === undefined ? (
        <div className="rounded-[8px] border border-[#DCE2E6] bg-white p-5 space-y-3" aria-busy="true">
          <div className="opd-skel h-5 w-48" />
          <div className="opd-skel h-24 w-full" />
        </div>
      ) : (
        <div className="rounded-[8px] border border-[#DCE2E6] bg-white">
          <div className="border-b border-[#DCE2E6] px-5 py-4 text-[14px] text-[#111C21]">
            {ctx.canSignOff
              ? "Sign-off access: enabled for your doctor account."
              : "Sign-off access: disabled. Only doctor accounts can sign off reports."}
          </div>
          <div className="px-5 py-6 text-[14px] text-[#64747C]">
            Select an order from the Worklist once Step 5 (templates, drafts, sign-off, and report printing) is built.
          </div>
        </div>
      )}
    </div>
  );
}
