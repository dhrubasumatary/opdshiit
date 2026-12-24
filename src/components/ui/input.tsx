import * as React from "react";
import { cn } from "@/lib/utils";

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "flex h-[38px] w-full min-w-0 rounded-[6px] border border-[#BFCAD0] bg-white px-3 py-1.5 text-[14px] leading-5 text-[#111C21] transition-colors duration-[120ms] placeholder:text-[#64747C] hover:border-[#93A5AF] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0B5D6B] disabled:cursor-not-allowed disabled:bg-[#F7F9FA] disabled:text-[#64747C]",
        className
      )}
      {...props}
    />
  );
}

export { Input };
