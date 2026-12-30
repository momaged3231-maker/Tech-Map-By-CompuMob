'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AnchoredPopover } from './popover';

/**
 * The overflow for a table row.
 *
 * A row with four buttons on it is a row nobody can scan: the eye reads four equal actions and
 * has to pick. One primary action stays on the row; everything else lives here, one click away
 * and out of the way.
 *
 * It is a real menu, not a floating div: the trigger is a button, opening it moves focus to the
 * first item, Escape closes it and puts focus back on the trigger, a click anywhere else closes
 * it, and Tab out of it closes it. A menu that can only be used with a mouse is a menu half the
 * people cannot use.
 */
export function RowMenu({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLSpanElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const popover = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    // Focus the first thing in the menu, so a keyboard lands inside it rather than on the page.
    const first = popover.current?.querySelector<HTMLElement>('a, button, [tabindex]:not([tabindex="-1"])');
    first?.focus();

    const onPointer = (event: MouseEvent) => {
      const target = event.target as Node;
      if (root.current?.contains(target) || popover.current?.contains(target)) return;
      setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setOpen(false);
        trigger.current?.focus();
      }
    };
    // Tabbing past the last item closes the menu instead of leaving it open behind the cursor.
    const onFocusOut = (event: FocusEvent) => {
      const target = event.target as Node;
      if (root.current?.contains(target) || popover.current?.contains(target)) return;
      setOpen(false);
    };

    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    document.addEventListener('focusin', onFocusOut);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('focusin', onFocusOut);
    };
  }, [open]);

  return (
    <span className="menu" ref={root}>
      <button
        ref={trigger}
        type="button"
        className="btn btn--sm btn-icon"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        title={label}
        onClick={() => setOpen((state) => !state)}
      >
        ⋯
      </button>
      <AnchoredPopover
        anchorRef={trigger}
        panelRef={popover}
        open={open}
        align="end"
        maxWidth={280}
        className="menu__popover"
        role="menu"
        ariaLabel={label}
        onClick={() => setOpen(false)}
      >
        {children}
      </AnchoredPopover>
    </span>
  );
}
