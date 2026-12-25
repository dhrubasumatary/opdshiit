import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xl text-sm font-medium transition-all duration-150 active:scale-[0.985] disabled:pointer-events-none disabled:opacity-45 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default:
          "opd-btn-optical text-primary-foreground",
        destructive:
          "bg-destructive text-destructive-foreground shadow-glass-xs hover:bg-destructive-hover",
        outline:
          "border border-input bg-card text-foreground shadow-glass-xs hover:border-border-hover hover:bg-hover/60",
        warning:
          "border border-warning-border bg-warning-bg text-warning shadow-glass-xs hover:bg-warning-hover hover:text-warning",
        secondary:
          "bg-glass-track text-foreground hover:bg-hover",
        ghost:
          "text-secondary-foreground hover:bg-glass-track hover:text-foreground active:scale-[0.99]",
        link: "h-auto px-0 text-primary underline-offset-4 hover:text-primary-hover hover:underline active:scale-100",
      },
      size: {
        default: "h-9 px-4",
        sm: "h-8 rounded-lg px-3 text-xs",
        lg: "h-11 rounded-xl px-5 text-sm font-semibold",
        icon: "size-9",
        "icon-sm": "size-8 rounded-lg",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

function Button({
  className,
  variant,
  size,
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
  }) {
  const Comp = asChild ? Slot : "button";
  return (
    <Comp
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}

export { Button, buttonVariants };
