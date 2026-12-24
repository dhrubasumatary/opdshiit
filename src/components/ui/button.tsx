import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[6px] text-[14px] leading-5 font-medium transition-colors duration-[130ms] ease-[cubic-bezier(0.2,0,0,1)] disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 shrink-0 [&_svg]:shrink-0 cursor-pointer",
  {
    variants: {
      variant: {
        default: "bg-[#1F5C58] text-white hover:bg-[#164643]",
        destructive: "bg-[#9E2A25] text-white hover:bg-[#8E2420]",
        outline:
          "border border-[#8F8980] bg-white text-[#1C1917] hover:bg-[#F5F3EF]",
        secondary:
          "border border-[#E8E5DF] bg-[#F2F0EC] text-[#57534E] hover:bg-[#EAE7E1] hover:text-[#1C1917]",
        ghost:
          "text-[#57534E] hover:bg-[#F5F3EF] hover:text-[#1C1917]",
        link: "text-[#1F5C58] hover:text-[#164643] hover:underline underline-offset-4 px-0 h-auto",
      },
      size: {
        default: "h-[38px] px-4",
        sm: "h-8 px-2.5 text-[13px]",
        lg: "h-[42px] px-5 text-[14px]",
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
