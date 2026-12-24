import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[6px] text-[14px] leading-5 font-medium transition-colors duration-[120ms] ease-out disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 shrink-0 [&_svg]:shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0B5D6B] cursor-pointer",
  {
    variants: {
      variant: {
        default: "bg-[#0B5D6B] text-white hover:bg-[#084954]",
        destructive: "bg-[#B42318] text-white hover:bg-[#931D14]",
        outline:
          "border border-[#BFCAD0] bg-white text-[#111C21] hover:bg-[#EEF2F5]",
        secondary:
          "border border-[#DCE2E6] bg-[#F7F9FA] text-[#43535B] hover:bg-[#EEF2F5] hover:text-[#111C21]",
        ghost:
          "text-[#0B5D6B] hover:bg-[#EEF2F5] hover:text-[#084954]",
        link: "text-[#0B5D6B] hover:text-[#084954] hover:underline underline-offset-4 px-0 h-auto",
      },
      size: {
        default: "h-[38px] px-4",
        sm: "h-8 px-2.5 text-[13px]",
        lg: "h-[44px] px-5 text-[15px]",
        icon: "size-9",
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
