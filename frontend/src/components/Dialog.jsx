import { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
const Dialog = ({ open, onClose, title, description, ariaLabel = "Dialog", children, footer, size = "md", closeOnBackdrop = true, closeOnEscape = true, initialFocusRef, className = "" }) => {
  const titleId = useId();
  const descriptionId = useId();
  const panelRef = useRef(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return undefined;
    const previouslyFocused = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const focusTarget = initialFocusRef?.current || panelRef.current?.querySelector("[data-dialog-initial-focus]") || panelRef.current?.querySelector('input:not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled]):not([aria-label="Close dialog"])') || panelRef.current;
    requestAnimationFrame(() => focusTarget?.focus());
    const handleKeyDown = (event) => {
      if (event.key === "Escape" && closeOnEscape) { event.preventDefault(); closeRef.current?.(); }
      if (event.key !== "Tab" || !panelRef.current) return;
      const focusable = [...panelRef.current.querySelectorAll(FOCUSABLE)];
      if (!focusable.length) { event.preventDefault(); panelRef.current.focus(); return; }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!panelRef.current.contains(document.activeElement)) { event.preventDefault(); (event.shiftKey ? last : first).focus(); }
      else if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
      if (previouslyFocused?.isConnected) previouslyFocused.focus();
    };
  }, [open, closeOnEscape, initialFocusRef]);

  if (!open || typeof document === "undefined") return null;
  const widths = { sm: "max-w-sm", md: "max-w-lg", lg: "max-w-2xl", xl: "max-w-4xl" };
  return createPortal(<div className="fixed inset-0 z-[100] flex items-end justify-center overflow-y-auto bg-slate-950/50 p-0 backdrop-blur-[2px] sm:items-center sm:p-4" onMouseDown={(event) => { if (closeOnBackdrop && event.target === event.currentTarget) onClose?.(); }}>
    <section ref={panelRef} role="dialog" aria-modal="true" aria-label={title ? undefined : ariaLabel} aria-labelledby={title ? titleId : undefined} aria-describedby={description ? descriptionId : undefined} tabIndex={-1}
      className={`my-0 max-h-[min(92dvh,48rem)] w-full overflow-y-auto rounded-t-dialog border border-border bg-surface shadow-elevated sm:my-8 sm:rounded-dialog ${widths[size] || widths.md} ${className}`}>
      <header className="flex items-start justify-between gap-4 border-b border-border px-5 py-4 sm:px-6">
        <div>{title ? <h2 id={titleId} className="text-lg font-semibold text-text-primary">{title}</h2> : null}{description ? <p id={descriptionId} className="mt-1 text-sm text-text-secondary">{description}</p> : null}</div>
        {onClose ? <button type="button" aria-label="Close dialog" onClick={onClose} className="-mr-2 -mt-1 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-control text-xl leading-none text-text-secondary hover:bg-surface-muted hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus">×</button> : null}
      </header>
      <div className="p-5 sm:p-6">{children}</div>
      {footer ? <footer className="border-t border-border bg-surface-muted/50 px-5 py-4 sm:px-6">{footer}</footer> : null}
    </section>
  </div>, document.body);
};
export default Dialog;
