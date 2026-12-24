'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import {
  IconAlert,
  IconInbox,
  IconRefresh,
  IconSearch,
} from './icons';

/**
 * The pieces every screen is built from.
 *
 * They exist so twelve screens cannot drift into twelve visual dialects: one header, one
 * card, one toolbar, one empty state, one loading state, one way of reporting a failed
 * request. Anything a screen needs that is not here belongs in globals.css, not in an
 * inline style on the page.
 */

export function PageHeader({
  title,
  subtitle,
  actions,
  children,
}: {
  title: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="page-head">
      <div className="page-head__text">
        <h1 className="page-title">{title}</h1>
        {subtitle ? <p className="page-sub">{subtitle}</p> : null}
        {children}
      </div>
      {actions ? <div className="page-actions">{actions}</div> : null}
    </header>
  );
}

export function Card({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return <section className={className ? `card ${className}` : 'card'}>{children}</section>;
}

export function CardHead({
  title,
  sub,
  actions,
}: {
  title: ReactNode;
  sub?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="card__head">
      <div>
        <h2 className="card__title">{title}</h2>
        {sub ? <p className="card__sub">{sub}</p> : null}
      </div>
      {actions ? <div className="row">{actions}</div> : null}
    </div>
  );
}

export function CardBody({ children, tight }: { children: ReactNode; tight?: boolean }) {
  return <div className={tight ? 'card__body card__body--tight' : 'card__body'}>{children}</div>;
}

export function CardFoot({ children }: { children: ReactNode }) {
  return <div className="card__foot">{children}</div>;
}

export function Toolbar({ children }: { children: ReactNode }) {
  return <div className="toolbar">{children}</div>;
}

export function Field({
  label,
  htmlFor,
  hint,
  error,
  children,
}: {
  label: string;
  htmlFor?: string;
  hint?: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div className="field">
      <label className="field__label" htmlFor={htmlFor}>
        {label}
      </label>
      {children}
      {error ? <span className="field__error">{error}</span> : null}
      {!error && hint ? <span className="field__hint">{hint}</span> : null}
    </div>
  );
}

export function SearchInput({
  value,
  onChange,
  placeholder,
  label,
  inline,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  label?: string;
  inline?: boolean;
}) {
  return (
    <div className={inline ? 'search search--inline' : 'search'}>
      <IconSearch size={15} />
      <input
        className="input"
        type="search"
        aria-label={label ?? placeholder}
        placeholder={placeholder}
        value={value}
        maxLength={200}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  label: string;
}) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function Badge({
  tone = 'muted',
  dot,
  children,
}: {
  tone?: 'success' | 'warning' | 'danger' | 'info' | 'muted';
  dot?: boolean;
  children: ReactNode;
}) {
  return (
    <span className="badge" data-tone={tone}>
      {dot ? <span className="dot" /> : null}
      {children}
    </span>
  );
}

/**
 * One status pill for every screen.
 *
 * Statuses arrive as API enums (active, spare, faulty, archived). They used to be rendered
 * three different ways - a green dot pill here, a flat grey lowercase pill there - which
 * makes the same fact look like three different facts. One mapping, one casing.
 */
const STATUS_TONES: Record<string, 'success' | 'warning' | 'danger' | 'info' | 'muted'> = {
  active: 'success',
  in_service: 'success',
  online: 'success',
  spare: 'info',
  stock: 'info',
  in_stock: 'info',
  maintenance: 'warning',
  faulty: 'danger',
  offline: 'danger',
  retired: 'muted',
  archived: 'muted',
  decommissioned: 'muted',
};

export function StatusPill({ status }: { status: string }) {
  const key = status.toLowerCase();
  const label = key.replace(/_/g, ' ');
  return (
    <Badge tone={STATUS_TONES[key] ?? 'muted'} dot>
      {label.charAt(0).toUpperCase() + label.slice(1)}
    </Badge>
  );
}

export function EmptyState({
  title,
  children,
  action,
  icon,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <div className="empty">
      <span className="empty__icon">{icon ?? <IconInbox size={18} />}</span>
      <p className="empty__title">{title}</p>
      {children ? <div className="empty__text">{children}</div> : null}
      {action ? <div className="empty__actions">{action}</div> : null}
    </div>
  );
}

export function LoadingState({ label, rows = 3 }: { label: string; rows?: number }) {
  return (
    <div aria-busy="true" aria-label={label}>
      <div className="loading">
        <span className="spinner" />
        {label}
      </div>
      <div className="skeleton" aria-hidden="true">
        {Array.from({ length: rows }).map((_, index) => (
          <span key={index} style={{ width: `${90 - index * 12}%` }} />
        ))}
      </div>
    </div>
  );
}

export function Alert({
  tone = 'info',
  title,
  children,
  action,
}: {
  tone?: 'info' | 'error' | 'warning';
  title?: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  const className = tone === 'info' ? 'alert alert--info' : `alert alert--${tone}`;
  return (
    <div className={className} role={tone === 'error' ? 'alert' : 'status'}>
      <IconAlert size={15} />
      <div className="alert__body">
        {title ? <p className="alert__title">{title}</p> : null}
        {children}
      </div>
      {action}
    </div>
  );
}

export interface ResourceState {
  error: string;
  canRetry: boolean;
  needsMfa: boolean;
  needsSignIn: boolean;
  permissionDenied?: boolean;
  reload: () => void;
}

/**
 * The failure states a request can end in, told apart the way the API tells them apart:
 * signed out, two-factor required, and a failed read with a retry. A screen that reports
 * all three as "something went wrong" sends the reader hunting for the wrong cause.
 */
export function ResourceAlerts({
  resource,
  what,
  onRetry,
}: {
  resource: ResourceState;
  what: string;
  onRetry?: () => void;
}) {
  const retry = onRetry ?? resource.reload;
  return (
    <>
      {resource.needsSignIn ? (
        <Alert tone="warning" title="You are signed out.">
          <Link href="/signin">Sign in</Link> to continue.
        </Alert>
      ) : null}
      {resource.needsMfa ? (
        <Alert tone="warning" title="Two-factor authentication is required for your role.">
          <Link href="/mfa">Set up or verify your authenticator</Link> before changing anything.
        </Alert>
      ) : null}
      {resource.permissionDenied ? (
        <Alert tone="warning" title="Your role cannot see this.">
          A tenant owner can change your role in <Link href="/members">Members</Link>.
        </Alert>
      ) : null}
      {resource.error ? (
        <Alert
          tone="error"
          title={`Could not load ${what}.`}
          action={
            resource.canRetry ? (
              <button type="button" className="btn btn--sm" onClick={retry}>
                <IconRefresh size={13} /> Try again
              </button>
            ) : null
          }
        >
          {resource.error}
        </Alert>
      ) : null}
    </>
  );
}

export function Stat({
  label,
  value,
  hint,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
}) {
  return (
    <div className="stat">
      <p className="stat__label">{label}</p>
      <p className="stat__value">{value}</p>
      {hint ? <p className="stat__hint">{hint}</p> : null}
    </div>
  );
}

export function Kv({ items }: { items: { label: string; value: ReactNode }[] }) {
  return (
    <dl className="kv">
      {items.map((item) => (
        <div className="kv__item" key={item.label}>
          <dt className="kv__label">{item.label}</dt>
          <dd className="kv__value">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}


/**
 * A toolbar with a filter panel behind one control.
 *
 * A row holding a customer picker, a site picker, a search box and a view toggle reads as
 * clutter, and clutter is what makes a tool feel unfinished. The row keeps the search and
 * one Filters button; everything else lives in the panel, and the active filters are shown
 * as chips you can clear without opening it.
 */
export function Filters({
  search,
  active = [],
  panel,
  summary,
  onClearAll,
}: {
  search?: ReactNode;
  active?: { key: string; label: string; value: string; onClear: () => void }[];
  panel?: ReactNode;
  summary?: ReactNode;
  onClearAll?: () => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <div className="toolbar">
        {search}
        {panel ? (
          <button
            type="button"
            className={open ? 'btn btn--sm btn--primary' : 'btn btn--sm'}
            aria-expanded={open}
            onClick={() => setOpen((state) => !state)}
          >
            Filters
            {active.length > 0 ? <span className="badge">{active.length}</span> : null}
          </button>
        ) : null}
        {active.length > 0 ? (
          <div className="chips">
            {active.map((chip) => (
              <span className="chip" key={chip.key}>
                {chip.label} <strong>{chip.value}</strong>
                <button type="button" aria-label={`Clear ${chip.label}`} onClick={chip.onClear}>
                  ×
                </button>
              </span>
            ))}
            {onClearAll && active.length > 1 ? (
              <button type="button" className="btn btn--sm btn--ghost" onClick={onClearAll}>
                Clear all
              </button>
            ) : null}
          </div>
        ) : null}
        <div className="toolbar__end">{summary}</div>
      </div>
      {open && panel ? <div className="filter-panel">{panel}</div> : null}
    </>
  );
}
