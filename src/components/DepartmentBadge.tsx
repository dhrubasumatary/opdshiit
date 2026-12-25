import {
  Activity,
  Droplets,
  FlaskConical,
  Microscope,
  Package,
  Scan,
  Stethoscope,
  TestTube2,
} from "lucide-react";
import {
  DEPARTMENT_LABELS,
  type ServiceDepartmentValue,
} from "../../convex/lib/constants";
import { Badge } from "@/components/ui/badge";
import { cn } from "../lib/utils";

type DeptKey = ServiceDepartmentValue | "package";

const DEPT_STYLE: Record<
  DeptKey,
  {
    bg: string;
    text: string;
    dot: string;
    border: string;
    icon: typeof Droplets;
    label: string;
  }
> = {
  hematology: {
    bg: "bg-dept-hema-bg",
    text: "text-dept-hema",
    dot: "bg-dept-hema",
    border: "border-dept-hema-border",
    icon: Droplets,
    label: DEPARTMENT_LABELS.hematology,
  },
  biochemistry: {
    bg: "bg-dept-bio-bg",
    text: "text-dept-bio",
    dot: "bg-dept-bio",
    border: "border-dept-bio-border",
    icon: FlaskConical,
    label: DEPARTMENT_LABELS.biochemistry,
  },
  microbiology: {
    bg: "bg-dept-micro-bg",
    text: "text-dept-micro",
    dot: "bg-dept-micro",
    border: "border-dept-micro-border",
    icon: TestTube2,
    label: DEPARTMENT_LABELS.microbiology,
  },
  histopathology: {
    bg: "bg-dept-histo-bg",
    text: "text-dept-histo",
    dot: "bg-dept-histo",
    border: "border-dept-histo-border",
    icon: Microscope,
    label: DEPARTMENT_LABELS.histopathology,
  },
  radiology: {
    bg: "bg-dept-rad-bg",
    text: "text-dept-rad",
    dot: "bg-dept-rad",
    border: "border-dept-rad-border",
    icon: Scan,
    label: DEPARTMENT_LABELS.radiology,
  },
  procedure: {
    bg: "bg-dept-proc-bg",
    text: "text-dept-proc",
    dot: "bg-dept-proc",
    border: "border-dept-proc-border",
    icon: Activity,
    label: DEPARTMENT_LABELS.procedure,
  },
  opd: {
    bg: "bg-dept-opd-bg",
    text: "text-dept-opd",
    dot: "bg-dept-opd",
    border: "border-dept-opd-border",
    icon: Stethoscope,
    label: DEPARTMENT_LABELS.opd,
  },
  package: {
    bg: "bg-dept-pkg-bg",
    text: "text-dept-pkg",
    dot: "bg-dept-pkg",
    border: "border-dept-pkg-border",
    icon: Package,
    label: "Package",
  },
};

export function DepartmentDot({
  department,
  className,
}: {
  department: DeptKey;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-block size-2 shrink-0 rounded-full",
        DEPT_STYLE[department].dot,
        className
      )}
    />
  );
}

export function DepartmentIconChip({
  department,
  className,
}: {
  department: DeptKey;
  className?: string;
}) {
  const cfg = DEPT_STYLE[department];
  const Icon = cfg.icon;
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-flex size-9 shrink-0 items-center justify-center rounded-xl",
        cfg.bg,
        cfg.text,
        className
      )}
    >
      <Icon className="size-4" />
    </span>
  );
}

export function DepartmentBadge({
  department,
  showIcon = true,
  className,
}: {
  department: DeptKey;
  showIcon?: boolean;
  className?: string;
}) {
  const cfg = DEPT_STYLE[department];
  const Icon = cfg.icon;
  return (
    <Badge
      variant="outline"
      className={cn(cfg.bg, cfg.text, cfg.border, className)}
    >
      {showIcon ? (
        <Icon className="size-3 shrink-0" />
      ) : (
        <span
          aria-hidden="true"
          className={cn("size-1.5 rounded-full", cfg.dot)}
        />
      )}
      {cfg.label}
    </Badge>
  );
}
