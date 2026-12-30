'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { IconCheck, IconChevronDown, IconSearch } from './icons';
import { AnchoredPopover } from './popover';

export interface ComboOption {
  id: string;
  label: string;
  hint?: string | undefined;
}

/** The sentinel id of the "add the name you typed" row: never a real record id. */
const CREATE_ID = '__create__';

/**
 * The one picker in the product.
 *
 * The old screens put a search input beside a native `<select>`, which is the raw browser
 * control Mo called out: a grey box with an OS-drawn arrow, and two controls where a reader
 * expects one. This is a single button that opens a list you can type into, so choosing a
 * customer and searching for one are the same gesture.
 *
 * Keyboard: the button opens with Enter, Space or ArrowDown; arrows move, Enter picks,
 * Escape closes and returns focus to the button. Options are real `role="option"` elements,
 * so a screen reader announces the list rather than a pile of divs.
 */
export function Combobox({
  id,
  label,
  value,
  onChange,
  options,
  placeholder = 'Choose…',
  term,
  onTerm,
  searchPlaceholder = 'Search…',
  loading,
  allLabel,
  emptyText = 'Nothing matches that search.',
  selectedLabel,
  onCreate,
}: {
  id?: string | undefined;
  label: string;
  value: string;
  onChange: (id: string) => void;
  options: ComboOption[];
  placeholder?: string | undefined;
  term?: string | undefined;
  onTerm?: ((term: string) => void) | undefined;
  searchPlaceholder?: string | undefined;
  loading?: boolean | undefined;
  allLabel?: string | undefined;
  emptyText?: string | undefined;
  /** The name of the current selection when the list no longer carries it. */
  selectedLabel?: string | undefined;
  /**
   * Offers the typed term as a new entry when the list has nothing matching it. The
   * list stops being a closed set: a name nobody added yet is one keystroke away.
   */
  onCreate?: ((term: string) => void) | undefined;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const root = useRef<HTMLSpanElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  // The panel renders at the end of <body>, so this is how the control can tell a click
  // inside it from a click on the page.
  const panel = useRef<HTMLDivElement | null>(null);
  const listId = useId();

  const typed = (term ?? '').trim();
  const offerCreate =
    onCreate !== undefined &&
    typed !== '' &&
    !options.some((option) => option.label.trim().toLowerCase() === typed.toLowerCase());

  const entries: ComboOption[] = [
    ...(allLabel ? [{ id: '', label: allLabel }] : []),
    ...options,
    ...(offerCreate ? [{ id: CREATE_ID, label: `Add "${typed}"`, hint: 'new entry' }] : []),
  ];

  const selected = options.find((option) => option.id === value) ?? null;
  const shown = allLabel && !value ? allLabel : (selected?.label ?? (value ? selectedLabel : undefined) ?? placeholder);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: MouseEvent) => {
      const target = event.target as Node;
      if (root.current?.contains(target) || panel.current?.contains(target)) return;
      setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        button.current?.focus();
      }
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const index = entries.findIndex((entry) => entry.id === value);
    setActive(index >= 0 ? index : 0);
    const focus = window.setTimeout(() => {
      if (onTerm) searchInput.current?.focus();
    }, 10);
    return () => window.clearTimeout(focus);
  }, [open]);

  function pick(entry: ComboOption) {
    if (entry.id === CREATE_ID) {
      onCreate?.(typed);
      setOpen(false);
      button.current?.focus();
      return;
    }
    onChange(entry.id);
    setOpen(false);
    button.current?.focus();
  }

  return (
    <span className="combo" ref={root}>
      <button
        type="button"
        id={id}
        ref={button}
        className="combo__button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={label}
        onClick={() => setOpen((state) => !state)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' && !open) {
            event.preventDefault();
            setOpen(true);
          }
        }}
      >
        <span className={selected || (allLabel && !value) || (value && selectedLabel) ? 'combo__value' : 'combo__value muted'}>
          {shown}
        </span>
        <IconChevronDown size={14} />
      </button>

      <AnchoredPopover
        anchorRef={button}
        panelRef={panel}
        open={open}
        className="combo__popover"
        id={`${listId}-panel`}
      >
          {onTerm ? (
            <span className="combo__search">
              <IconSearch size={14} />
              <input
                ref={searchInput}
                type="search"
                value={term ?? ''}
                placeholder={searchPlaceholder}
                aria-label={`Search ${label.toLowerCase()}`}
                onChange={(event) => onTerm(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'ArrowDown') {
                    event.preventDefault();
                    setActive((index) => Math.min(index + 1, entries.length - 1));
                  } else if (event.key === 'ArrowUp') {
                    event.preventDefault();
                    setActive((index) => Math.max(index - 1, 0));
                  } else if (event.key === 'Enter') {
                    event.preventDefault();
                    const entry = entries[active];
                    if (entry) pick(entry);
                  }
                }}
              />
            </span>
          ) : null}

          <span className="combo__list" role="listbox" id={listId} aria-label={label}>
            {loading ? <span className="combo__note">Loading…</span> : null}
            {!loading && entries.length === 0 ? (
              <span className="combo__note">{emptyText}</span>
            ) : null}            {entries.map((entry, index) => {
              const isSelected = entry.id === value || (entry.id === '' && !value);
              return (
                <button
                  type="button"
                  key={entry.id || 'all'}
                  role="option"
                  aria-selected={isSelected}
                  className="combo__option"
                  data-active={index === active}
                  onMouseEnter={() => setActive(index)}
                  onClick={() => pick(entry)}
                >
                  <span className="combo__option-label">{entry.label}</span>
                  {entry.hint ? <span className="combo__option-hint">{entry.hint}</span> : null}
                  {isSelected ? <IconCheck size={14} /> : null}
                </button>
              );
            })}
          </span>
      </AnchoredPopover>
    </span>
  );
}
