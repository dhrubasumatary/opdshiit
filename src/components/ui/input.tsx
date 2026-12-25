import * as React from "react";
import { cn } from "@/lib/utils";

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "flex h-9 w-full min-w-0 rounded-md border border-input bg-card/95 px-3 py-1.5 text-sm text-foreground shadow-glass-xs transition-colors duration-150 placeholder:text-muted-foreground hover:border-border-hover focus-visible:border-primary focus-visible:bg-card disabled:cursor-not-allowed disabled:border-border disabled:bg-muted disabled:text-muted-foreground",
        className
      )}
      {...props}
    />
  );
}

export { Input };
