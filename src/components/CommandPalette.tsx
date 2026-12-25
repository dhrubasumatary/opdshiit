import { useEffect, useState } from "react";
import { useQuery } from "convex/react";
import {
  ClipboardList,
  Microscope,
  Palette,
  ReceiptIndianRupee,
  Settings2,
  UserPlus,
  Users,
} from "lucide-react";
import { useNavigate } from "react-router";
import { api } from "../../convex/_generated/api";
import {
  formatGenderShort,
  formatPatientAgeLabel,
  SCREEN_ACCESS,
  type AppRole,
} from "../../convex/lib/constants";
import { formatPaise } from "../lib/format";
import { useSession } from "../lib/session";
import { DepartmentDot } from "./DepartmentBadge";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "./ui/command";
import { Dialog, DialogContent, DialogTitle } from "./ui/dialog";
import { StatusDot } from "./ui/status-dot";

export function CommandPalette({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { user, canQuery } = useSession();
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const trimmed = query.trim();

  const canFrontDesk = (SCREEN_ACCESS.frontDesk as readonly AppRole[]).includes(
    user.role
  );
  const canWorklist = (SCREEN_ACCESS.worklist as readonly AppRole[]).includes(
    user.role
  );
  const isAdmin = user.role === "admin";

  const patients = useQuery(
    api.patients.search,
    open && canQuery && canFrontDesk && trimmed.length >= 2
      ? { term: trimmed }
      : "skip"
  );

  const orders = useQuery(
    api.orders.searchWorklist,
    open && canQuery && canWorklist && trimmed.length >= 2
      ? { term: trimmed }
      : "skip"
  );

  useEffect(() => {
    if (!open) setQuery("");
  }, [open]);

  function run(fn: () => void) {
    onOpenChange(false);
    fn();
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        hideCloseButton
        className="max-w-lg overflow-hidden p-0"
      >
        <DialogTitle className="sr-only">Quick jump</DialogTitle>
        <Command shouldFilter={false}>
          <CommandInput
            value={query}
            onValueChange={setQuery}
            placeholder="Search patient, Lab No, or screen..."
          />
          <CommandList>
            <CommandEmpty>
              {trimmed.length >= 2 ? "No matches." : "Type name, mobile, UHID, or Lab No."}
            </CommandEmpty>

            {trimmed.length >= 2 && canFrontDesk && patients && patients.length > 0 && (
              <CommandGroup heading="Patients">
                {patients.slice(0, 6).map((pt) => (
                  <CommandItem
                    key={pt._id}
                    value={`pt:${pt._id}`}
                    onSelect={() =>
                      run(() => navigate(`/front-desk?patientId=${pt._id}`))
                    }
                  >
                    <div className="min-w-0">
                      <div className="truncate font-medium text-foreground">
                        {pt.title ? `${pt.title} ${pt.fullName}` : pt.fullName}
                      </div>
                      <div className="text-xs text-muted-foreground tabular-nums">
                        {formatPatientAgeLabel(pt)} · {formatGenderShort(pt.gender)} ·{" "}
                        {pt.mobile}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2 text-xs">
                      <span className="opd-mono rounded-sm bg-muted px-1.5 py-0.5 text-secondary-foreground">
                        {pt.uhid}
                      </span>
                      {pt.duesPaise > 0 && (
                        <StatusDot
                          tone="warn"
                          label={formatPaise(pt.duesPaise)}
                        />
                      )}
                    </div>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}

            {trimmed.length >= 2 && canWorklist && orders && orders.length > 0 && (
              <CommandGroup heading="Orders">
                {orders.slice(0, 6).map((ord) => (
                  <CommandItem
                    key={ord._id}
                    value={`ord:${ord._id}`}
                    onSelect={() =>
                      run(() => navigate(`/result-entry?orderId=${ord._id}`))
                    }
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <DepartmentDot department={ord.department} />
                      <div className="min-w-0">
                        <div className="truncate font-medium text-foreground">
                          {ord.serviceName}
                        </div>
                        <div className="truncate text-xs text-muted-foreground">
                          {ord.patientSnapshot.fullName} ·{" "}
                          <span className="opd-mono">{ord.labNo}</span>
                        </div>
                      </div>
                    </div>
                    <span className="shrink-0 text-xs text-secondary-foreground">
                      {ord.status === "signed_off"
                        ? "Signed"
                        : ord.status === "draft_entered"
                          ? "Draft"
                          : ord.status === "sample_collected"
                            ? "Collected"
                            : "Waiting"}
                    </span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}

            <CommandGroup heading="Go to">
              {canFrontDesk && (
                <>
                  <CommandItem
                    value="nav-front-desk"
                    onSelect={() => run(() => navigate("/front-desk"))}
                  >
                    <span className="inline-flex items-center gap-2">
                      <ClipboardList className="size-4 text-primary" />
                      Front desk
                    </span>
                  </CommandItem>
                  <CommandItem
                    value="action-new-patient"
                    onSelect={() =>
                      run(() => navigate("/front-desk?action=register"))
                    }
                  >
                    <span className="inline-flex items-center gap-2">
                      <UserPlus className="size-4 text-primary" />
                      New patient
                    </span>
                  </CommandItem>
                </>
              )}
              {canWorklist && (
                <CommandItem
                  value="nav-worklist"
                  onSelect={() => run(() => navigate("/worklist"))}
                >
                  <span className="inline-flex items-center gap-2">
                    <Microscope className="size-4 text-primary" />
                    Worklist
                  </span>
                </CommandItem>
              )}
              {isAdmin && (
                <>
                  <CommandItem
                    value="nav-admin-staff"
                    onSelect={() => run(() => navigate("/admin?tab=staff"))}
                  >
                    <span className="inline-flex items-center gap-2">
                      <Users className="size-4 text-primary" />
                      Staff
                    </span>
                  </CommandItem>
                  <CommandItem
                    value="nav-admin-collection"
                    onSelect={() =>
                      run(() => navigate("/admin?tab=collection"))
                    }
                  >
                    <span className="inline-flex items-center gap-2">
                      <ReceiptIndianRupee className="size-4 text-primary" />
                      Daily collection
                    </span>
                  </CommandItem>
                  <CommandItem
                    value="nav-admin-branding"
                    onSelect={() => run(() => navigate("/admin?tab=branding"))}
                  >
                    <span className="inline-flex items-center gap-2">
                      <Palette className="size-4 text-primary" />
                      Facility &amp; print
                    </span>
                  </CommandItem>
                  <CommandItem
                    value="nav-admin-services"
                    onSelect={() => run(() => navigate("/admin?tab=services"))}
                  >
                    <span className="inline-flex items-center gap-2">
                      <Settings2 className="size-4 text-primary" />
                      Services
                    </span>
                  </CommandItem>
                </>
              )}
            </CommandGroup>
          </CommandList>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
