import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded-[4px] border px-1.5 py-0.5 text-[11px] leading-4 font-medium whitespace-nowrap transition-colors duration-[130ms] ease-[cubic-bezier(0.2,0,0,1)]",
  {
    variants: {
      variant: {
        default: "border-[#E8E5DF] bg-[#F2F0EC] text-[#1C1917]",
        secondary: "border-[#E8E5DF] bg-[#F2F0EC] text-[#57534E]",
        outline: "border-[#E8E5DF] bg-white text-[#57534E]",
        success: "border-[#CFE2D8] bg-[#ECF4F0] text-[#275A44]",
        info: "border-[#CBDBE4] bg-[#ECF3F7] text-[#1E4E68]",
        warning: "border-[#EAD6B4] bg-[#FAF3E6] text-[#7C4A03]",
        destructive: "border-[#E8C5C3] bg-[#FAEDEC] text-[#8E2420]",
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
