import * as React from "react";
import { cn } from "@/lib/utils";

function Kbd({ className, ...props }: React.ComponentProps<"kbd">) {
  return (
    <kbd
      data-slot="kbd"
      className={cn(
        "opd-mono inline-flex h-5 min-w-5 items-center justify-center rounded-sm border border-paper-border bg-card px-1.5 text-xs leading-none text-secondary-foreground",
        className
      )}
      {...props}
    />
  );
}

export { Kbd };
