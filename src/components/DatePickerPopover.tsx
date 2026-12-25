import { useState } from "react";
import { format, parseISO } from "date-fns";
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight } from "lucide-react";
import { DayPicker } from "react-day-picker";
import { cn } from "../lib/utils";
import { Button } from "./ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "./ui/popover";

/**
 * Clean popover date picker replacing native browser `<input type="date">`.
 * Reads/writes IST `YYYY-MM-DD` strings.
 */
export function DatePickerPopover({
  value,
  onChange,
  disabled = false,
  ariaLabel = "Pick date",
  className,
}: {
  value: string;
  onChange: (nextIsoDate: string) => void;
  disabled?: boolean;
  ariaLabel?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const selected = value ? parseISO(value) : undefined;
  const displayLabel = selected ? format(selected, "dd MMM yyyy") : "Pick date";

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled}
          aria-label={ariaLabel}
          className={cn(
            "justify-start gap-2 font-normal tabular-nums",
            className
          )}
        >
          <CalendarIcon
            className="size-3.5 shrink-0 text-muted-foreground"
            strokeWidth={1.7}
          />
          <span>{displayLabel}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-auto p-3">
        <DayPicker
          mode="single"
          selected={selected}
          defaultMonth={selected}
          onSelect={(date) => {
            if (date) {
              // Format calendar date components directly so negative-UTC browsers never shift back a day.
              onChange(format(date, "yyyy-MM-dd"));
              setOpen(false);
            }
          }}
          components={{
            Chevron: ({ orientation }) =>
              orientation === "left" ? (
                <ChevronLeft className="size-4" strokeWidth={1.7} />
              ) : (
                <ChevronRight className="size-4" strokeWidth={1.7} />
              ),
          }}
          classNames={{
            months: "flex flex-col gap-2",
            month: "space-y-3",
            month_caption: "flex items-center justify-between px-1",
            caption_label: "text-sm font-semibold text-foreground",
            nav: "flex items-center gap-1",
            button_previous:
              "inline-flex size-7 cursor-pointer items-center justify-center rounded-md border border-border bg-card text-secondary-foreground hover:bg-hover",
            button_next:
              "inline-flex size-7 cursor-pointer items-center justify-center rounded-md border border-border bg-card text-secondary-foreground hover:bg-hover",
            month_grid: "w-full border-collapse",
            weekdays: "flex",
            weekday:
              "w-8 text-center text-xs font-medium text-muted-foreground",
            week: "mt-1 flex w-full",
            day: "size-8 p-0 text-center text-xs",
            day_button:
              "inline-flex size-8 cursor-pointer items-center justify-center rounded-md text-xs font-normal text-foreground transition-colors hover:bg-accent hover:text-primary",
            selected:
              "[&>button]:bg-primary [&>button]:font-semibold [&>button]:text-primary-foreground [&>button]:hover:bg-primary",
            today: "[&>button]:ring-1 [&>button]:ring-primary/40",
            outside: "[&>button]:text-muted-foreground/50",
          }}
        />
      </PopoverContent>
    </Popover>
  );
}
