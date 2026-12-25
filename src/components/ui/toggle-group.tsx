import * as React from "react";
import * as ToggleGroupPrimitive from "@radix-ui/react-toggle-group";
import { motion } from "motion/react";
import { SPRING_THUMB } from "@/lib/motion";
import { cn } from "@/lib/utils";

const ToggleGroupContext = React.createContext<{
  id: string;
  size: "sm" | "default";
  activeValue: string | undefined;
}>({
  id: "tg",
  size: "default",
  activeValue: undefined,
});

function ToggleGroup({
  className,
  size = "default",
  children,
  ...props
}: React.ComponentProps<typeof ToggleGroupPrimitive.Root> & {
  size?: "sm" | "default";
}) {
  const id = React.useId();
  const isSingle = props.type === "single";
  const singleValue = isSingle ? props.value : undefined;
  const activeValue = typeof singleValue === "string" ? singleValue : undefined;

  return (
    <ToggleGroupPrimitive.Root
      data-slot="toggle-group"
      data-size={size}
      className={cn(
        "inline-flex items-center gap-0.5 rounded-full border border-glass-divider bg-glass-track p-0.5",
        size === "sm" ? "h-8" : "h-9",
        className
      )}
      {...props}
    >
      <ToggleGroupContext.Provider value={{ id, size, activeValue }}>
        {children}
      </ToggleGroupContext.Provider>
    </ToggleGroupPrimitive.Root>
  );
}

function ToggleGroupItem({
  className,
  children,
  value,
  ...props
}: React.ComponentProps<typeof ToggleGroupPrimitive.Item>) {
  const { id, size, activeValue } = React.useContext(ToggleGroupContext);
  const isControlledSingle = activeValue !== undefined;
  const isActive = isControlledSingle && activeValue === value;

  return (
    <ToggleGroupPrimitive.Item
      data-slot="toggle-group-item"
      value={value}
      className={cn(
        "relative inline-flex h-full cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-full font-medium text-secondary-foreground transition-colors duration-150 hover:text-foreground disabled:pointer-events-none disabled:opacity-50 data-[state=on]:text-foreground",
        !isControlledSingle && "data-[state=on]:opd-glass-thumb",
        size === "sm" ? "px-2 text-xs" : "px-3 text-sm",
        className
      )}
      {...props}
    >
      {isActive && (
        <motion.span
          layoutId={`${id}-toggle-thumb`}
          transition={SPRING_THUMB}
          aria-hidden="true"
          className="opd-glass-thumb pointer-events-none absolute inset-0 rounded-full"
        />
      )}
      <span className="relative z-10 inline-flex items-center gap-1.5">
        {children}
      </span>
    </ToggleGroupPrimitive.Item>
  );
}

export { ToggleGroup, ToggleGroupItem };
