import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { HelpCircle, X } from "lucide-react";
import type { AppRole } from "../../convex/lib/constants";
import { Button } from "./ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "./ui/tooltip";

export type TourStep = {
  id: string;
  selector: string;
  fallbackSelector?: string;
  title: string;
  body: string;
  padding?: number;
};

export function getTourStorageKey(role: AppRole): string {
  return `opd_desk_tour_v1_${role}`;
}

function readTourState(role: AppRole): string | null {
  try {
    return window.localStorage.getItem(getTourStorageKey(role));
  } catch {
    return null;
  }
}

function writeTourState(role: AppRole, state: "done" | "dismissed") {
  try {
    window.localStorage.setItem(getTourStorageKey(role), state);
  } catch {
    // Ignore restricted storage errors.
  }
}

const ROLE_TOURS: Record<AppRole, ReadonlyArray<TourStep>> = {
  reception: [
    {
      id: "fd-new-patient",
      selector: '[data-tour="fd-new-patient"]',
      title: "Register a patient",
      body: "Click here to add someone new. Only name, mobile, age, and gender are needed.",
    },
    {
      id: "fd-search",
      selector: '[data-tour="fd-search"]',
      title: "Find anyone fast",
      body: "Type a name, 10-digit mobile, or UHID. One mobile number can hold an entire family.",
    },
    {
      id: "fd-date-tabs",
      selector: '[data-tour="fd-date-tabs"]',
      title: "Browse by date or dues",
      body: "Switch between Today, Yesterday, any calendar date, All patients, or pending Dues.",
    },
    {
      id: "fd-bill-desk",
      selector: '[data-tour="fd-bill-desk"]',
      fallbackSelector: '[data-tour="fd-bill-mobile"]',
      title: "Build the bill",
      body: "Pick consultations, tests, or packages on the left to add them to this bill.",
    },
    {
      id: "fd-bill-pay",
      selector: '[data-tour="fd-bill-pay"]',
      title: "Take payment & print",
      body: "Choose Cash, UPI QR, Card, or Bank, verify the amount, then save and print the receipt.",
    },
  ],
  admin: [
    {
      id: "admin-nav",
      selector: '[data-tour="admin-nav-pill"]',
      fallbackSelector: '[data-tour="admin-mobile-menu"]',
      title: "Switch desks anytime",
      body: "Move between Front desk, Worklist, and Admin from this bar.",
    },
    {
      id: "admin-staff",
      selector: '[data-tour="admin-tab-staff"]',
      title: "Staff accounts",
      body: "Add staff, reset passwords, or deactivate accounts. Inactive users are signed out at once.",
    },
    {
      id: "admin-services",
      selector: '[data-tour="admin-tab-services"]',
      title: "Services & prices",
      body: "Update consultations, tests, and packages here. New prices apply to future bills.",
    },
    {
      id: "admin-payments",
      selector: '[data-tour="admin-tab-payments"]',
      title: "UPI QR & gateways",
      body: "Set your clinic UPI ID for live QR billing, and view Card POS / gateway setup details.",
    },
    {
      id: "admin-collection",
      selector: '[data-tour="admin-tab-collection"]',
      title: "Daily collection",
      body: "Review daily totals split by Cash, UPI, Card, Bank, and pending dues.",
    },
  ],
  lab: [
    {
      id: "wl-filter",
      selector: '[data-tour="wl-filter-btn"]',
      title: "Date & department filters",
      body: "Pick Today, Yesterday, or any date and narrow orders by department.",
    },
    {
      id: "wl-tabs",
      selector: '[data-tour="wl-status-tabs"]',
      title: "Order progress",
      body: "Move through All, Collect, To sign, and Done from one worklist.",
    },
    {
      id: "wl-collect",
      selector: '[data-tour="wl-collect-btn"]',
      fallbackSelector: '[data-tour="re-collect-bar"]',
      title: "Collect samples",
      body: "Record sample collection time here to unlock result entry.",
    },
    {
      id: "re-dock",
      selector: '[data-tour="re-editor-dock"]',
      title: "Save draft for doctor",
      body: "Enter test values and save a draft. A doctor reviews and signs the final report.",
    },
  ],
  doctor: [
    {
      id: "wl-filter",
      selector: '[data-tour="wl-filter-btn"]',
      title: "Date & department filters",
      body: "Check Today, Yesterday, or earlier dates, or filter to drafts ready for review.",
    },
    {
      id: "wl-tabs",
      selector: '[data-tour="wl-status-tabs"]',
      title: "Review queue",
      body: "Open To sign for waiting reports, and Done for finalized signed reports.",
    },
    {
      id: "re-dock",
      selector: '[data-tour="re-editor-dock"]',
      title: "Sign off & print",
      body: "Verify values and sign off. Signed reports stay versioned and audit-logged.",
    },
  ],
};

function findVisibleElement(step: TourStep): HTMLElement | null {
  const tryMatch = (sel: string) => {
    const nodes = document.querySelectorAll<HTMLElement>(sel);
    for (const el of nodes) {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const style = window.getComputedStyle(el);
        if (style.visibility !== "hidden" && style.display !== "none") {
          return el;
        }
      }
    }
    return null;
  };
  return (
    tryMatch(step.selector) ??
    (step.fallbackSelector ? tryMatch(step.fallbackSelector) : null)
  );
}

type Rect = { top: number; left: number; width: number; height: number };

function computePopoverStyle(
  rect: Rect,
  cardWidth: number,
  cardHeight: number
): React.CSSProperties {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const gutter = 12;
  const gap = 14;

  const isNarrow = vw < 640;
  const width = isNarrow ? Math.max(240, vw - gutter * 2) : cardWidth;

  let left = rect.left + rect.width / 2 - width / 2;
  left = Math.max(gutter, Math.min(vw - width - gutter, left));

  const spaceBelow = vh - (rect.top + rect.height);
  const spaceAbove = rect.top;

  let top = rect.top + rect.height + gap;
  if (spaceBelow < cardHeight + gap + gutter && spaceAbove >= cardHeight + gap + gutter) {
    top = rect.top - cardHeight - gap;
  } else if (spaceBelow < cardHeight + gap + gutter) {
    top = Math.max(gutter, vh - cardHeight - gutter);
  }

  return { top, left, width };
}

export function TourGuideButton({ onClick }: { onClick: () => void }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          data-tour="guide-trigger"
          onClick={onClick}
          aria-label="Open quick guide"
          className="opd-glass-pill size-9 rounded-full text-muted-foreground hover:text-foreground"
        >
          <HelpCircle className="size-4" />
        </Button>
      </TooltipTrigger>
      <TooltipContent side="bottom">Quick guide</TooltipContent>
    </Tooltip>
  );
}

export function GuidedTourController({
  role,
  open,
  onOpenChange,
  blocked,
}: {
  role: AppRole;
  open: boolean;
  onOpenChange: (next: boolean) => void;
  blocked: boolean;
}) {
  const [promptVisible, setPromptVisible] = useState(false);
  const [activeSteps, setActiveSteps] = useState<TourStep[]>([]);
  const [stepIdx, setStepIdx] = useState(0);
  const [targetRect, setTargetRect] = useState<Rect | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const [cardSize, setCardSize] = useState({ width: 320, height: 152 });

  // Gentle non-blocking prompt once per role (zero forced overlay hijack).
  useEffect(() => {
    setPromptVisible(false);
    if (readTourState(role) !== null || open || blocked) return;
    const timer = window.setTimeout(() => {
      const reachable = ROLE_TOURS[role].some(
        (s) => findVisibleElement(s) !== null
      );
      if (reachable) setPromptVisible(true);
    }, 900);
    return () => window.clearTimeout(timer);
  }, [role, open, blocked]);

  const startFromPrompt = useCallback(() => {
    setPromptVisible(false);
    onOpenChange(true);
  }, [onOpenChange]);

  const dismissPrompt = useCallback(() => {
    writeTourState(role, "dismissed");
    setPromptVisible(false);
  }, [role]);

  // Snapshot currently reachable steps when opened.
  useEffect(() => {
    if (!open) {
      setTargetRect(null);
      return;
    }
    setPromptVisible(false);
    const available = ROLE_TOURS[role].filter(
      (s) => findVisibleElement(s) !== null
    );
    if (available.length === 0) {
      onOpenChange(false);
      return;
    }
    setActiveSteps(available);
    setStepIdx(0);
  }, [open, role, onOpenChange]);

  const closeTour = useCallback(() => {
    writeTourState(role, "done");
    onOpenChange(false);
    const trigger = document.querySelector<HTMLElement>(
      '[data-tour="guide-trigger"]'
    );
    trigger?.focus();
  }, [role, onOpenChange]);

  const currentStep = activeSteps[stepIdx] ?? null;

  const measureCurrent = useCallback(() => {
    if (!open || !currentStep) return;
    const el = findVisibleElement(currentStep);
    if (!el) {
      setTargetRect(null);
      return;
    }
    const r = el.getBoundingClientRect();
    const pad = currentStep.padding ?? 6;
    setTargetRect({
      top: Math.max(4, r.top - pad),
      left: Math.max(4, r.left - pad),
      width: Math.min(window.innerWidth - 8, r.width + pad * 2),
      height: Math.min(window.innerHeight - 8, r.height + pad * 2),
    });
  }, [open, currentStep]);

  useLayoutEffect(() => {
    if (!open || !currentStep) return;
    const el = findVisibleElement(currentStep);
    if (el) {
      el.scrollIntoView({
        behavior: "instant",
        block: "nearest",
        inline: "nearest",
      });
    }
    const raf = window.requestAnimationFrame(measureCurrent);
    const t = window.setTimeout(measureCurrent, 80);
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(t);
    };
  }, [open, currentStep, measureCurrent]);

  useEffect(() => {
    if (!open) return;
    let rafId = 0;
    const schedule = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        measureCurrent();
      });
    };
    window.addEventListener("resize", schedule);
    window.addEventListener("scroll", schedule, true);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("scroll", schedule, true);
    };
  }, [open, measureCurrent]);

  useLayoutEffect(() => {
    if (!open || !cardRef.current) return;
    const r = cardRef.current.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) {
      setCardSize({ width: r.width, height: r.height });
    }
  }, [open, stepIdx, currentStep?.id]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        closeTour();
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        setStepIdx((i) => Math.min(activeSteps.length - 1, i + 1));
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        setStepIdx((i) => Math.max(0, i - 1));
      }
    }
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [open, activeSteps.length, closeTour]);

  if (blocked) return null;

  return (
    <>
      {promptVisible &&
        !open &&
        createPortal(
          <div className="opd-glass-popover opd-no-print fixed right-4 bottom-20 z-40 w-64 rounded-2xl border border-glass-border p-3.5 sm:top-16 sm:bottom-auto">
            <p className="text-xs font-medium text-foreground">
              New here? Take a 30-second tour.
            </p>
            <div className="mt-2.5 flex items-center justify-end gap-1.5">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={dismissPrompt}
              >
                Not now
              </Button>
              <Button type="button" size="sm" onClick={startFromPrompt}>
                Show me
              </Button>
            </div>
          </div>,
          document.body
        )}

      {open &&
        currentStep &&
        targetRect &&
        createPortal(
          <div className="opd-no-print fixed inset-0 z-50">
            <div
              className="fixed inset-0"
              aria-hidden="true"
            />
            <div
              aria-hidden="true"
              className="opd-tour-cutout"
              style={{
                top: targetRect.top,
                left: targetRect.left,
                width: targetRect.width,
                height: targetRect.height,
              }}
            />

            <div
              ref={cardRef}
              role="dialog"
              aria-modal="false"
              aria-labelledby="opd-tour-title"
              aria-describedby="opd-tour-body"
              className="opd-glass-popover fixed z-50 w-80 max-w-full rounded-2xl border border-glass-border p-4 transition-[top,left] duration-200 motion-reduce:transition-none"
              style={computePopoverStyle(
                targetRect,
                cardSize.width,
                cardSize.height
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground tabular-nums">
                  {stepIdx + 1} of {activeSteps.length}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  onClick={closeTour}
                  aria-label="Close guide"
                  className="size-7 rounded-full text-muted-foreground hover:text-foreground"
                >
                  <X className="size-3.5" />
                </Button>
              </div>

              <h2
                id="opd-tour-title"
                className="mt-1 text-sm font-semibold text-foreground"
              >
                {currentStep.title}
              </h2>
              <p
                id="opd-tour-body"
                className="mt-1 text-xs leading-relaxed text-secondary-foreground"
              >
                {currentStep.body}
              </p>

              <div className="mt-3.5 flex items-center justify-between gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={closeTour}
                >
                  Skip
                </Button>
                <div className="flex items-center gap-1.5">
                  {stepIdx > 0 && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setStepIdx((i) => i - 1)}
                    >
                      Back
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      if (stepIdx + 1 < activeSteps.length) {
                        setStepIdx((i) => i + 1);
                      } else {
                        closeTour();
                      }
                    }}
                  >
                    {stepIdx + 1 < activeSteps.length ? "Next" : "Done"}
                  </Button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
