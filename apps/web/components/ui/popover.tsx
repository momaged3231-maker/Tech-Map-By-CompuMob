'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';

/** Space between the control and the panel, and the smallest gap to the window edge. */
const GAP = 6;
const EDGE = 8;

/**
 * A panel that opens from a control and is never clipped by the box it belongs to.
 *
 * The pickers and row menus used to be absolutely positioned inside their own control, so
 * whatever box the control sat in decided whether they could be read: a card clips its
 * content to keep its rounded corners, and a table scrolls its rows inside `.table-wrap`.
 * A picker near the bottom of a card was cut off at the card's edge and painted under the
 * next card, and a row menu was cut off by the table's own scroll box. Raising z-index does
 * not help, because clipping is not a stacking problem.
 *
 * So the panel leaves the box: it renders at the end of `<body>`, is positioned against the
 * control's own rectangle in viewport coordinates, flips above the control when there is no
 * room below, stays inside the window, and repositions while the page or the table scrolls.
 *
 * The owner keeps the behaviour it already had (when it opens, how it closes, where focus
 * goes). It passes `anchorRef` for the control and `panelRef` so its outside-click test can
 * tell a click inside the panel from a click on the page.
 */
export function AnchoredPopover({
  anchorRef,
  panelRef,
  open,
  className,
  align = 'start',
  maxWidth = 340,
  minWidth,
  role,
  id,
  ariaLabel,
  onClick,
  children,
}: {
  /** The control the panel hangs from. */
  anchorRef: RefObject<HTMLElement | null>;
  /** Filled with the panel element, so the owner can test clicks and move focus inside it. */
  panelRef?: RefObject<HTMLDivElement | null> | undefined;
  open: boolean;
  /** The panel's own class: it keeps the look it had when it lived inside the control. */
  className: string;
  /** Which edge of the control the panel lines up with. */
  align?: 'start' | 'end' | undefined;
  /** Widest the panel may be, before the window gets the last word. */
  maxWidth?: number | undefined;
  /** Narrowest the panel may be. Defaults to the control's own width. */
  minWidth?: number | undefined;
  role?: string | undefined;
  id?: string | undefined;
  ariaLabel?: string | undefined;
  onClick?: (() => void) | undefined;
  children: ReactNode;
}) {
  const [mounted, setMounted] = useState(false);
  const [ready, setReady] = useState(false);
  const panel = useRef<HTMLDivElement | null>(null);

  useEffect(() => setMounted(true), []);

  const setRefs = useCallback(
    (node: HTMLDivElement | null) => {
      panel.current = node;
      if (panelRef) panelRef.current = node;
    },
    [panelRef],
  );

  const place = useCallback(() => {
    const anchor = anchorRef.current;
    const node = panel.current;
    if (!anchor || !node) return;

    const a = anchor.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const widest = Math.max(160, Math.min(maxWidth, vw - EDGE * 2));

    node.style.minWidth = `${Math.min(minWidth ?? a.width, widest)}px`;
    node.style.maxWidth = `${widest}px`;

    const height = node.offsetHeight;
    const width = node.offsetWidth;

    const below = vh - a.bottom - GAP - EDGE;
    const above = a.top - GAP - EDGE;
    const flipUp = height > below && above > below;
    const room = Math.max(120, flipUp ? above : below);

    if (height > room) {
      // Nothing fits on either side: the panel keeps its place and scrolls inside itself.
      node.style.maxHeight = `${room}px`;
      node.style.overflowY = 'auto';
    } else {
      node.style.maxHeight = '';
      node.style.overflowY = '';
    }

    const shown = Math.min(height, room);
    let top = flipUp ? a.top - GAP - shown : a.bottom + GAP;
    top = Math.max(EDGE, Math.min(top, vh - EDGE - shown));

    let left = align === 'end' ? a.right - width : a.left;
    left = Math.max(EDGE, Math.min(left, Math.max(EDGE, vw - EDGE - width)));

    node.style.top = `${Math.round(top)}px`;
    node.style.left = `${Math.round(left)}px`;
    node.style.visibility = 'visible';
    setReady(true);
  }, [align, anchorRef, maxWidth, minWidth]);

  // Layout effect, not effect: the panel is measured and placed before the browser paints,
  // so it never appears at the top-left corner for a frame.
  useLayoutEffect(() => {
    if (!open) {
      setReady(false);
      return;
    }
    place();
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [open, place]);

  if (!mounted || !open) return null;

  return createPortal(
    <div
      ref={setRefs}
      className={className}
      role={role}
      id={id}
      aria-label={ariaLabel}
      onClick={onClick}
      data-ready={ready ? 'true' : 'false'}
    >
      {children}
    </div>,
    document.body,
  );
}
