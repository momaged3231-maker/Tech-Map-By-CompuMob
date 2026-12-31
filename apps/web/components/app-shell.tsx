'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { MeData } from '@techmap/contracts';
import { useApi } from '@/lib/use-api';
import { REMOTE_CONFIG_PATH, remoteAvailable, type RemoteDesktopConfig } from '@/lib/remote-desktop';
import { signOut } from '@/lib/session-client';
import {
  IconAlert,
  IconAssets,
  IconAudit,
  IconCheck,
  IconClose,
  IconConnections,
  IconCustomers,
  IconDiagrams,
  IconDocuments,
  IconGrid,
  IconLocations,
  IconMembers,
  IconMenu,
  IconNetworks,
  IconProjects,
  IconSearch,
  IconSignOut,
  IconSites,
} from './ui/icons';

/**
 * The frame every product screen sits in.
 *
 * One frame, not two. Before this, four screens had a sidebar and eight had a footer line of
 * links that changed from page to page, so the navigation moved under the reader as they
 * walked through the product. Now the rail is rendered once, by the layout, and every route
 * inherits it.
 *
 * The order is the order the work happens in: the client and their sites, then the
 * equipment on them, then the drawings and files that describe them, then who may see it.
 * Diagrams and documents used to sit in the middle of the inventory, between assets and
 * networks, which split one group of screens in two.
 */
const NAV: { label: string; items: { href: string; label: string; icon: ReactNode }[] }[] = [
  {
    label: 'Clients',
    items: [
      { href: '/customers', label: 'Customers', icon: <IconCustomers size={16} /> },
      { href: '/sites', label: 'Sites', icon: <IconSites size={16} /> },
      { href: '/locations', label: 'Locations', icon: <IconLocations size={16} /> },
      { href: '/projects', label: 'Projects', icon: <IconProjects size={16} /> },
    ],
  },
  {
    label: 'Inventory',
    items: [
      { href: '/assets', label: 'Assets', icon: <IconAssets size={16} /> },
      { href: '/alerts', label: 'Alerts', icon: <IconAlert size={16} /> },
      { href: '/networks', label: 'Networks', icon: <IconNetworks size={16} /> },
      { href: '/connections', label: 'Connections', icon: <IconConnections size={16} /> },
    ],
  },
  {
    label: 'Service',
    items: [{ href: '/work', label: 'Work', icon: <IconCheck size={16} /> }],
  },
  {
    label: 'Records',
    items: [
      { href: '/documents', label: 'Documents', icon: <IconDocuments size={16} /> },
      { href: '/diagrams', label: 'Diagrams', icon: <IconDiagrams size={16} /> },
    ],
  },
  {
    label: 'Administration',
    items: [
      { href: '/audit', label: 'Audit trail', icon: <IconAudit size={16} /> },
      { href: '/members', label: 'Members', icon: <IconMembers size={16} /> },
    ],
  },
];

const SECTION_TITLES: Record<string, string> = {
  'device-control': 'Device control',
  customers: 'Customers',
  sites: 'Sites',
  locations: 'Locations',
  projects: 'Projects',
  assets: 'Assets',
  alerts: 'Alerts',
  work: 'Work',
  networks: 'Networks',
  connections: 'Connections',
  documents: 'Documents',
  diagrams: 'Diagrams',
  audit: 'Audit trail',
  members: 'Members',
  search: 'Search',
  welcome: 'Your company',
  mfa: 'Two-factor',
};

export type Crumb = { label: string; href?: string };

/**
 * Breadcrumbs belong to the page, not to the path: a customer's trail should say the
 * customer's name, which only the page knows. A page calls `useBreadcrumbs` and the frame
 * renders what it set; a page that sets nothing falls back to the section it lives in.
 */
const CrumbsContext = createContext<{ set: (items: Crumb[]) => void }>({ set: () => undefined });

export function useBreadcrumbs(items: Crumb[]) {
  const { set } = useContext(CrumbsContext);
  const key = items.map((item) => `${item.label}|${item.href ?? ''}`).join('>');
  useEffect(() => {
    set(items);
  }, [key, set]);
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/).slice(0, 2);
  return parts.map((part) => part[0]?.toUpperCase() ?? '').join('') || 'TM';
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? '';
  const router = useRouter();
  const searchInput = useRef<HTMLInputElement>(null);
  const me = useApi<MeData>('/api/v1/me');
  // Device control is offered only when the API says this person may use it. With the flag off
  // the navigation is exactly what it was before this screen existed.
  const deviceControl = useApi<RemoteDesktopConfig>(REMOTE_CONFIG_PATH);
  const nav = useMemo(() => {
    if (!remoteAvailable(deviceControl.data)) return NAV;
    return NAV.map((group) =>
      group.label === 'Inventory'
        ? {
            ...group,
            items: [...group.items, { href: '/device-control', label: 'Device control', icon: <IconNetworks size={16} /> }],
          }
        : group,
    );
  }, [deviceControl.data]);
  const [crumbs, setCrumbs] = useState<Crumb[]>([]);
  const [navOpen, setNavOpen] = useState(false);

  const set = useCallback((items: Crumb[]) => setCrumbs(items), []);
  const context = useMemo(() => ({ set }), [set]);

  // A new page is a new place: the drawer closes and the page starts at the top.
  useEffect(() => {
    setNavOpen(false);
  }, [pathname]);

  // An account whose password the product has not checked goes to the change screen
  // and stays there. The API refuses every tenant call for that account anyway; this
  // is what stops the shell from painting a frame around a wall of errors.
  useEffect(() => {
    if (me.data && me.data.passwordPolicy.current === false && pathname !== '/password') {
      router.replace('/password');
    }
  }, [me.data, pathname, router]);

  // A signed-in account that belongs to no company has nothing to look at: every screen
  // behind this frame is tenant-scoped, so the frame sends it to the one screen that can
  // change that - create a company, or accept an invitation - instead of painting a page
  // of refusals it cannot act on.
  useEffect(() => {
    if (!me.data) return;
    // The password wall comes first; that screen is outside this frame.
    if (me.data.passwordPolicy.current === false) return;
    if (me.data.memberships.length > 0) return;
    if (pathname === '/welcome') return;
    router.replace('/welcome');
  }, [me.data, pathname, router]);

  const membership = me.data?.memberships?.[0] ?? null;
  const who = me.data?.displayName ?? me.data?.email ?? 'Signed in';
  const section = pathname.split('/').filter(Boolean)[0] ?? '';
  const trail: Crumb[] =
    crumbs.length > 0
      ? crumbs
      : [{ label: SECTION_TITLES[section] ?? 'TechMap' }];

  return (
    <CrumbsContext.Provider value={context}>
      <div className="shell">
        <aside className="sidebar" data-open={navOpen} aria-label="Sections">
          <Link className="sidebar__brand" href="/customers">
            <span className="sidebar__mark" aria-hidden="true">
              <IconGrid size={16} />
            </span>
            <span>
              <span className="sidebar__name">TechMap</span>
              <span className="sidebar__tag">by Compu Mob</span>
            </span>
          </Link>

          <nav className="sidebar__nav">
            {nav.map((group) => (
              <div className="nav-group" key={group.label}>
                <p className="nav-group__label">{group.label}</p>
                {group.items.map((item) => {
                  const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                  return (
                    <Link
                      key={item.href}
                      className="nav-item"
                      href={item.href}
                      aria-current={active ? 'page' : undefined}
                    >
                      {item.icon}
                      {item.label}
                    </Link>
                  );
                })}
              </div>
            ))}
          </nav>

          <div className="sidebar__foot">
            <span className="avatar" aria-hidden="true">
              {initials(who)}
            </span>
            <span className="sidebar__user">
              <span className="sidebar__user-name">{who}</span>
              <span className="sidebar__user-meta">
                {membership ? membership.role.replace(/_/g, ' ').toLowerCase() : 'no tenant'}
              </span>
            </span>
            <button
              type="button"
              className="btn-icon"
              aria-label="Sign out"
              title="Sign out"
              onClick={() => {
                void signOut().then(
                  () => window.location.assign('/signin'),
                  () => window.location.assign('/signin'),
                );
              }}
            >
              <IconSignOut size={16} />
            </button>
          </div>
        </aside>

        <div className="backdrop" data-open={navOpen} onClick={() => setNavOpen(false)} />

        <div className="main">
          <header className="topbar">
            <button
              type="button"
              className="btn-icon topbar__menu"
              aria-label="Open navigation"
              aria-expanded={navOpen}
              onClick={() => setNavOpen((open) => !open)}
            >
              {navOpen ? <IconClose size={18} /> : <IconMenu size={18} />}
            </button>

            <nav className="crumbs" aria-label="Breadcrumb">
              {trail.map((crumb, index) => {
                const last = index === trail.length - 1;
                return (
                  <span key={`${crumb.label}-${index}`} className="row" style={{ gap: 6 }}>
                    {index > 0 ? <span className="crumbs__sep">/</span> : null}
                    {crumb.href && !last ? (
                      <Link href={crumb.href}>{crumb.label}</Link>
                    ) : (
                      <span className={last ? 'crumbs__here' : undefined}>{crumb.label}</span>
                    )}
                  </span>
                );
              })}
            </nav>

            <span className="topbar__spacer" />

            {/*
              One search for the whole product, in the frame rather than on a page: someone
              looking for an IP should not first have to guess which screen owns it.
            */}
            <form
              className="global-search"
              role="search"
              onSubmit={(event) => {
                event.preventDefault();
                const term = searchInput.current?.value.trim() ?? '';
                if (term.length >= 2) router.push(`/search?q=${encodeURIComponent(term)}`);
              }}
            >
              <IconSearch size={15} />
              <label className="visually-hidden" htmlFor="app-search-input">
                Search assets, sites, customers, networks and documents
              </label>
              <input
                id="app-search-input"
                ref={searchInput}
                type="search"
                name="q"
                placeholder="Search tag, serial, IP, site or customer"
                maxLength={200}
                autoComplete="off"
                defaultValue={pathname === '/search' ? undefined : ''}
              />
            </form>

            <div className="topbar__actions">
              <span className="user-chip" title={membership ? `Tenant ${membership.tenantId}` : who}>
                <span className="avatar" aria-hidden="true">
                  {initials(who)}
                </span>
                <span>{who}</span>
                {membership ? <span className="badge">{membership.role.replace(/_/g, ' ')}</span> : null}
              </span>
            </div>
          </header>

          <main className="content">
            {me.needsSignIn ? (
              <div className="alert alert--warning" role="alert">
                <div className="alert__body">
                  You are signed out. <Link href="/signin">Sign in</Link>.
                </div>
              </div>
            ) : null}
            {children}
          </main>
        </div>
      </div>
    </CrumbsContext.Provider>
  );
}
