'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { IconCheck, IconChevronDown, IconSearch } from './icons';

export interface ComboOption {
  id: string;
  label: string;
  hint?: string | undefined;
}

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
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const root = useRef<HTMLSpanElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const listId = useId();

  const entries: ComboOption[] = allLabel
    ? [{ id: '', label: allLabel }, ...options]
    : options;

  const selected = options.find((option) => option.id === value) ?? null;

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: MouseEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  function pick(entry: ComboOption) {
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
        <span className={selected || (allLabel && !value) ? 'combo__value' : 'combo__value muted'}>
          {allLabel && !value ? allLabel : (selected?.label ?? placeholder)}
        </span>
        <IconChevronDown size={14} />
      </button>

      {open ? (
        <span className="combo__popover">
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
            ) : null}
            {entries.map((entry, index) => {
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
        </span>
      ) : null}
    </span>
  );
}
