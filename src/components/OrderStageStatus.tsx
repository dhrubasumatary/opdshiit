import { Check } from "lucide-react";
import { StatusDot, type StatusTone } from "@/components/ui/status-dot";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

export function OrderStageStatus({
  pendingSample = 0,
  sampleCollected = 0,
  draft = 0,
  signed = 0,
  total = 0,
  hasOnlyDirectOrders = false,
  opdOnly = false,
  className,
}: {
  pendingSample?: number;
  sampleCollected?: number;
  draft?: number;
  signed?: number;
  total?: number;
  hasOnlyDirectOrders?: boolean;
  opdOnly?: boolean;
  className?: string;
}) {
  if (opdOnly || total === 0) {
    return (
      <span
        className={cn(
          "inline-flex items-center gap-1 whitespace-nowrap text-xs text-muted-foreground",
          className
        )}
      >
        <Check className="size-3 text-success" />
        OPD
      </span>
    );
  }

  let tone: StatusTone = "muted";
  let label = "Pending";

  if (signed === total) {
    tone = "ok";
    label = total > 1 ? `Signed ${signed}/${total}` : "Signed";
  } else if (signed > 0) {
    tone = "info";
    label = `${signed}/${total} signed`;
  } else if (draft > 0) {
    tone = "info";
    label = draft > 1 ? `${draft} drafts` : "Draft";
  } else if (pendingSample > 0 && !hasOnlyDirectOrders) {
    tone = "warn";
    label = "Collect";
  } else if (sampleCollected > 0 || hasOnlyDirectOrders) {
    tone = "info";
    label = "In lab";
  }

  const sampleDone = hasOnlyDirectOrders || pendingSample === 0;
  const resultDone = signed === total || (draft > 0 && sampleCollected === 0 && pendingSample === 0);
  const signedDone = signed === total;

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className={cn("inline-flex cursor-default", className)}>
          <StatusDot tone={tone} label={label} className="tabular-nums" />
        </span>
      </TooltipTrigger>
      <TooltipContent side="top" className="font-normal">
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
          <span>Billed ✓</span>
          <span className="opacity-50">·</span>
          <span>
            {hasOnlyDirectOrders ? "No sample" : sampleDone ? "Sample ✓" : "Sample …"}
          </span>
          <span className="opacity-50">·</span>
          <span>{resultDone ? "Result ✓" : "Result …"}</span>
          <span className="opacity-50">·</span>
          <span>{signedDone ? "Signed ✓" : "Signed …"}</span>
        </span>
      </TooltipContent>
    </Tooltip>
  );
}
