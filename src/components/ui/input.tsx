import * as React from "react";
import { cn } from "@/lib/utils";

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "flex h-[38px] w-full min-w-0 rounded-[6px] border border-[#8F8980] bg-white px-3 py-1.5 text-[14px] leading-5 text-[#1C1917] transition-colors duration-[130ms] placeholder:text-[#6B655E] hover:border-[#57534E] disabled:cursor-not-allowed disabled:border-[#E8E5DF] disabled:bg-[#F2F0EC] disabled:text-[#6B655E]",
        className
      )}
      {...props}
    />
  );
}

export { Input };
