import { useId } from "react";
import { cn } from "@/lib/utils";

type BrandMarkSize = "sm" | "default" | "lg" | "boot";
type BrandMarkVariant = "brand" | "inverse" | "mono";

const SIZE_CLASSES: Record<BrandMarkSize, string> = {
  sm: "size-7",
  default: "size-8",
  lg: "size-14",
  boot: "size-20",
};

/**
 * Clean iOS-style clinical squircle mark with luminous teal-to-ocean gradient
 * and a softly rounded geometric medical cross. Recognizable from 16px favicon to boot.
 */
export function BrandMark({
  size = "default",
  variant = "brand",
  className,
}: {
  size?: BrandMarkSize;
  variant?: BrandMarkVariant;
  className?: string;
}) {
  const gradId = useId();
  const isMono = variant === "mono";

  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={cn(
        "shrink-0",
        variant === "brand" && "opd-mark-shadow",
        SIZE_CLASSES[size],
        className
      )}
    >
      <defs>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" className="opd-mark-stop-a" />
          <stop offset="100%" className="opd-mark-stop-b" />
        </linearGradient>
      </defs>
      <rect
        x="1"
        y="1"
        width="62"
        height="62"
        rx="16"
        fill={isMono ? "currentColor" : `url(#${gradId})`}
        className={isMono ? "opacity-15" : undefined}
      />
      <rect
        x="1.5"
        y="1.5"
        width="61"
        height="61"
        rx="15.5"
        stroke="white"
        strokeOpacity={isMono ? "0" : "0.35"}
        strokeWidth="1"
      />
      <rect
        x="26.5"
        y="15"
        width="11"
        height="34"
        rx="5.5"
        fill={isMono ? "currentColor" : "white"}
        fillOpacity={isMono ? "1" : "0.96"}
      />
      <rect
        x="15"
        y="26.5"
        width="34"
        height="11"
        rx="5.5"
        fill={isMono ? "currentColor" : "white"}
        fillOpacity={isMono ? "1" : "0.96"}
      />
    </svg>
  );
}
