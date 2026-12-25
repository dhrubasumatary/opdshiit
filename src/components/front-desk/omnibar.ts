import { normalizeIndianMobile } from "../../../convex/lib/constants";

export type OmnibarInputKind =
  | "empty"
  | "short"
  | "uhid"
  | "mobile"
  | "partial_mobile"
  | "name";

export type ClassifiedOmnibarInput = {
  kind: OmnibarInputKind;
  trimmed: string;
  normalizedMobile: string;
  upper: string;
};

export function classifyOmnibarInput(raw: string): ClassifiedOmnibarInput {
  const trimmed = raw.trim();
  const upper = trimmed.toUpperCase();
  const normalizedMobile = normalizeIndianMobile(trimmed);

  if (!trimmed) {
    return { kind: "empty", trimmed, normalizedMobile, upper };
  }
  if (/^OPD-\d/i.test(upper)) {
    return { kind: "uhid", trimmed, normalizedMobile, upper };
  }
  if (/^[+\d\s\-()]+$/.test(trimmed)) {
    if (/^\d{10}$/.test(normalizedMobile)) {
      return { kind: "mobile", trimmed, normalizedMobile, upper };
    }
    if (normalizedMobile.length >= 2) {
      return { kind: "partial_mobile", trimmed, normalizedMobile, upper };
    }
    return { kind: "short", trimmed, normalizedMobile, upper };
  }
  if (trimmed.length < 2) {
    return { kind: "short", trimmed, normalizedMobile, upper };
  }
  return { kind: "name", trimmed, normalizedMobile, upper };
}

export function formatMobileDisplay(mobile: string): string {
  const digits = normalizeIndianMobile(mobile);
  if (digits.length === 10) {
    return `${digits.slice(0, 5)} ${digits.slice(5)}`;
  }
  return mobile;
}

export function getIstGreeting(now: Date = new Date()): string {
  const hourStr = new Intl.DateTimeFormat("en-IN", {
    hour: "2-digit",
    hour12: false,
    timeZone: "Asia/Kolkata",
  }).format(now);
  const hour = Number(hourStr);
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

export function formatIstClock(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata",
  }).format(now);
}
