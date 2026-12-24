import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

// Static badges stay neutral dark/muted ink.
// Amber and red are reserved strictly for real warnings/errors/inactive status.
const badgeVariants = cva(
  "inline-flex items-center rounded-[4px] border px-2 py-0.5 text-[12px] leading-4 font-medium whitespace-nowrap transition-colors duration-[140ms] ease-out",
  {
    variants: {
      variant: {
        default: "border-[#DCE2E6] bg-[#F7F9FA] text-[#111C21]",
        secondary: "border-[#DCE2E6] bg-[#F7F9FA] text-[#43535B]",
        outline: "border-[#DCE2E6] bg-white text-[#43535B]",
        success: "border-[#DCE2E6] bg-[#F7F9FA] text-[#111C21]",
        warning: "border-[#F2CFA0] bg-[#FEF6EA] text-[#9A3D08]",
        destructive: "border-[#F3C4C0] bg-[#FDF2F2] text-[#B42318]",
      },
    },
    defaultVariants: {
      variant: "secondary",
    },
  }
);

function Badge({
  className,
  variant,
  ...props
}: React.ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return (
    <span
      data-slot="badge"
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    />
  );
}

export { Badge, badgeVariants };
