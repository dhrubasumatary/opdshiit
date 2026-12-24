import { useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";

export function WorklistPage() {
  const ctx = useQuery(api.users.getScreenContext, { screen: "worklist" });

  return (
    <div className="mx-auto max-w-[760px] space-y-4 pt-2">
      <h1 className="text-[20px] leading-[28px] font-semibold text-[#111C21]">
        Worklist
      </h1>

      {ctx === undefined ? (
        <div className="rounded-[8px] border border-[#DCE2E6] bg-white p-5 space-y-3" aria-busy="true">
          <div className="opd-skel h-10 w-full" />
          <div className="opd-skel h-10 w-full" />
          <div className="opd-skel h-10 w-full" />
        </div>
      ) : (
        <div className="rounded-[8px] border border-[#DCE2E6] bg-white px-5 py-6 text-[14px] text-[#64747C]">
          No orders yet. Lab and radiology worklist with status, department, and IST date filters arrives in Step 4.
        </div>
      )}
    </div>
  );
}
