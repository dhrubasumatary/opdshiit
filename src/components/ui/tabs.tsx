import * as React from "react";
import * as TabsPrimitive from "@radix-ui/react-tabs";
import { motion } from "motion/react";
import { SPRING_THUMB } from "@/lib/motion";
import { cn } from "@/lib/utils";

const TabsContext = React.createContext<{
  id: string;
  activeValue: string | undefined;
  variant: "underline" | "pill";
}>({
  id: "tabs",
  activeValue: undefined,
  variant: "underline",
});

function Tabs({
  value,
  defaultValue,
  onValueChange,
  variant = "underline",
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Root> & {
  variant?: "underline" | "pill";
}) {
  const id = React.useId();
  const [internalValue, setInternalValue] = React.useState(defaultValue);
  const activeValue = value !== undefined ? value : internalValue;

  const handleValueChange = React.useCallback(
    (next: string) => {
      if (value === undefined) {
        setInternalValue(next);
      }
      onValueChange?.(next);
    },
    [value, onValueChange]
  );

  return (
    <TabsContext.Provider value={{ id, activeValue, variant }}>
      <TabsPrimitive.Root
        data-slot="tabs"
        value={activeValue}
        defaultValue={defaultValue}
        onValueChange={handleValueChange}
        {...props}
      />
    </TabsContext.Provider>
  );
}

function TabsList({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.List>) {
  const { variant } = React.useContext(TabsContext);
  return (
    <TabsPrimitive.List
      data-slot="tabs-list"
      className={cn(
        variant === "pill"
          ? "opd-no-scrollbar inline-flex items-center gap-0.5 overflow-x-auto rounded-lg border border-glass-divider bg-glass-track p-1"
          : "opd-no-scrollbar flex items-center gap-1 overflow-x-auto overflow-y-hidden border-b border-border/70",
        className
      )}
      {...props}
    />
  );
}

function TabsTrigger({
  className,
  value,
  children,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Trigger>) {
  const { id, activeValue, variant } = React.useContext(TabsContext);
  const isActive = activeValue === value;

  return (
    <TabsPrimitive.Trigger
      data-slot="tabs-trigger"
      value={value}
      className={cn(
        "relative inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap text-sm font-medium transition-colors duration-150 disabled:pointer-events-none disabled:opacity-50",
        variant === "pill"
          ? "h-7 rounded-md px-3 text-xs text-secondary-foreground hover:text-foreground data-[state=active]:text-foreground"
          : "h-9 px-3 text-secondary-foreground hover:text-foreground data-[state=active]:text-primary",
        className
      )}
      {...props}
    >
      {variant === "pill" && isActive && (
        <motion.span
          layoutId={`${id}-tab-pill`}
          transition={SPRING_THUMB}
          aria-hidden="true"
          className="opd-glass-thumb pointer-events-none absolute inset-0 rounded-md"
        />
      )}
      <span className="relative z-10 inline-flex items-center gap-1.5">
        {children}
      </span>
      {variant === "underline" && isActive && (
        <motion.span
          layoutId={`${id}-tab-underline`}
          transition={SPRING_THUMB}
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-primary"
        />
      )}
    </TabsPrimitive.Trigger>
  );
}

function TabsContent({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Content>) {
  return (
    <TabsPrimitive.Content
      data-slot="tabs-content"
      className={cn(
        "outline-none duration-150 data-[state=active]:animate-in data-[state=active]:fade-in-0",
        className
      )}
      {...props}
    />
  );
}

export { Tabs, TabsList, TabsTrigger, TabsContent };
