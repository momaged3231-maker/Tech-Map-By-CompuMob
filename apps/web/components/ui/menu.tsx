'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';

/**
 * The overflow for a table row.
 *
 * A row with four buttons on it is a row nobody can scan: the eye reads four equal actions and
 * has to pick. One primary action stays on the row; everything else lives here, one click away
 * and out of the way.
 */
export function RowMenu({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: MouseEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <span className="menu" ref={root}>
      <button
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
      {open ? (
        <span className="menu__popover" role="menu" onClick={() => setOpen(false)}>
          {children}
        </span>
      ) : null}
    </span>
  );
}
