/**
 * Shared guard for single-key shortcuts so `/`, `j`, `k`, etc. never leak
 * into open dialogs, popovers, or editable form fields.
 */
export function shouldIgnoreShortcut(
  event: KeyboardEvent,
  options?: { allowModified?: boolean }
): boolean {
  if (event.defaultPrevented) return true;
  if (!options?.allowModified && (event.ctrlKey || event.metaKey || event.altKey)) {
    return true;
  }

  if (
    document.querySelector(
      '[role="dialog"], [role="alertdialog"], [data-state="open"][data-slot="popover-content"]'
    )
  ) {
    return true;
  }

  const target = event.target as HTMLElement | null;
  if (!target) return false;
  const tag = target.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    target.isContentEditable
  );
}
