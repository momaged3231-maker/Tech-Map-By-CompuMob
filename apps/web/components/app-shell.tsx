'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useRef, type ReactNode } from 'react';
import type { MeData } from '@techmap/contracts';
import { useApi } from '../lib/use-api';
import { signOut } from '../lib/session-client';

/**
 * The frame every product screen sits in.
 *
 * Three things a person needs before they can trust a screen: where they are (the
 * section rail, with the current section marked by more than colour), who they are
 * signed in as (name, role, tenant), and a way out (sign out, two-factor).
 *
 * The rail is a vertical list on a desktop and a horizontal, scrollable strip on a
 * phone, which is the same information in the shape the screen has room for. Both are
 * built with logical properties, so a right-to-left document mirrors them without a
 * second stylesheet.
 *
 * The signed-in context comes from GET /v1/me, which is the only endpoint that reports
 * the caller's own identity and membership. It does not return a tenant *name*, so the
 * shell shows the role and the tenant id rather than inventing a label.
 */
const NAV = [
  { href: '/customers', label: 'Customers' },
  { href: '/sites', label: 'Sites' },
  { href: '/locations', label: 'Locations' },
  { href: '/projects', label: 'Projects' },
  { href: '/assets', label: 'Assets' },
  { href: '/diagrams', label: 'Diagrams' },
  { href: '/documents', label: 'Documents' },
  { href: '/networks', label: 'Networks' },
  { href: '/connections', label: 'Connections' },
  { href: '/audit', label: 'Audit trail' },
  { href: '/members', label: 'Members' },
] as const;

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? '';
  const router = useRouter();
  const searchInput = useRef<HTMLInputElement>(null);
  const me = useApi<MeData>('/api/v1/me');

  const membership = me.data?.memberships?.[0] ?? null;
  const who = me.data?.displayName ?? me.data?.email ?? 'Signed in';

  return (
    <div className="app-shell">
      <header className="app-topbar">
        <p className="app-brand">
          <Link href="/customers">TechMap</Link> <span className="app-brand-sub">by Compu Mob</span>
        </p>

        {/*
          One search box for the whole product, in the frame rather than on a page:
          a technician looking for an IP should not first have to decide which screen
          owns it. Submitting goes to /search, which is the page that can show every
          kind of result with the field that matched.
        */}
        <form
          className="app-search"
          role="search"
          onSubmit={(event) => {
            event.preventDefault();
            const term = searchInput.current?.value.trim() ?? '';
            if (term.length >= 2) router.push(`/search?q=${encodeURIComponent(term)}`);
          }}
        >
          <label className="visually-hidden" htmlFor="app-search-input">
            Search assets, sites, customers, networks and documents
          </label>
          <input
            id="app-search-input"
            ref={searchInput}
            type="search"
            name="q"
            placeholder="Search a tag, serial, IP, site or customer"
            maxLength={200}
            autoComplete="off"
          />
          <button type="submit">Search</button>
        </form>

        <div className="app-context">
          {me.busy ? (
            <span aria-busy="true">Loading your account…</span>
          ) : me.data ? (
            <>
              <span className="app-user">{who}</span>
              {membership ? <span className="badge">{membership.role}</span> : null}
              {membership ? (
                <span className="app-tenant" title={membership.tenantId}>
                  Tenant {membership.tenantId.slice(0, 8)}
                </span>
              ) : (
                <span className="app-tenant">No tenant yet</span>
              )}
            </>
          ) : (
            <span>{me.error || 'Could not read your account.'}</span>
          )}
          <Link className="app-context-link" href="/mfa">
            Two-factor
          </Link>
          <button
            type="button"
            className="app-signout"
            onClick={() => {
              void signOut().then(
                () => window.location.assign('/signin'),
                () => window.location.assign('/signin'),
              );
            }}
          >
            Sign out
          </button>
        </div>
      </header>

      <nav className="app-nav" aria-label="Sections">
        {NAV.map((item) => {
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <Link key={item.href} href={item.href} aria-current={active ? 'page' : undefined}>
              {item.label}
            </Link>
          );
        })}
      </nav>

      <main className="app-main">
        {me.needsSignIn ? (
          <p role="alert">
            You are signed out. <Link href="/signin">Sign in</Link>.
          </p>
        ) : null}
        {me.needsMfa ? (
          <p role="alert">
            Your role needs two-factor authentication before it can change anything.{' '}
            <Link href="/mfa">Set up or verify your authenticator</Link>.
          </p>
        ) : null}
        {children}
      </main>
    </div>
  );
}
