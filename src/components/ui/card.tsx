import * as React from "react";
import { cn } from "@/lib/utils";

function Card({
  className,
  padding = "default",
  ...props
}: React.ComponentProps<"div"> & {
  padding?: "none" | "sm" | "default";
}) {
  return (
    <div
      data-slot="card"
      className={cn(
        "opd-inset-card rounded-2xl text-card-foreground",
        padding === "sm" && "p-4",
        padding === "default" && "p-5",
        className
      )}
      {...props}
    />
  );
}

function CardHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-header"
      className={cn("flex items-center justify-between gap-3", className)}
      {...props}
    />
  );
}

function CardTitle({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-title"
      className={cn("text-sm font-semibold text-foreground", className)}
      {...props}
    />
  );
}

function CardContent({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div data-slot="card-content" className={cn("", className)} {...props} />
  );
}

function CardFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-footer"
      className={cn(
        "flex items-center justify-between gap-3 border-t border-border bg-ledger px-4 py-3",
        className
      )}
      {...props}
    />
  );
}

export { Card, CardHeader, CardTitle, CardContent, CardFooter };
