import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium transition-colors duration-150",
  {
    variants: {
      variant: {
        default: "border-accent-border bg-accent text-primary",
        secondary: "border-border bg-muted text-secondary-foreground",
        outline: "border-border bg-card text-secondary-foreground",
        success: "border-success-border bg-success-bg text-success",
        info: "border-info-border bg-info-bg text-info",
        warning: "border-warning-border bg-warning-bg text-warning",
        destructive:
          "border-destructive-border bg-destructive-bg text-destructive-text",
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
