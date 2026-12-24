import { useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";

export function FrontDeskPage() {
  const ctx = useQuery(api.users.getScreenContext, { screen: "frontDesk" });

  return (
    <div className="mx-auto max-w-[760px] pt-10 sm:pt-16">
      <h1 className="mb-4 text-[20px] leading-[28px] font-semibold text-[#111C21]">
        Front desk
      </h1>

      {ctx === undefined ? (
        <div className="space-y-3" aria-busy="true" aria-label="Loading front desk">
          <div className="flex flex-col gap-2.5 sm:flex-row">
            <div className="opd-skel h-[44px] flex-1" />
            <div className="opd-skel h-[44px] w-full sm:w-[132px]" />
          </div>
          <div className="opd-skel h-[64px] w-full rounded-[8px]" />
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-col gap-2.5 sm:flex-row">
            <Input
              type="text"
              disabled
              placeholder="Search patient by mobile, name, or UHID"
              aria-label="Patient search (coming in Step 2)"
              className="h-[44px] text-[15px]"
            />
            <Button size="lg" disabled>
              New patient
            </Button>
          </div>

          <div className="rounded-[8px] border border-[#DCE2E6] bg-white px-5 py-6 text-[14px] text-[#64747C]">
            Patient search and registration arrive in Step 2. Billing and receipt printing arrive in Step 3.
          </div>
        </div>
      )}
    </div>
  );
}
