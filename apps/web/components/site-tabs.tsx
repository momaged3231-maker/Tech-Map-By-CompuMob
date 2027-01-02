'use client';

import Link from 'next/link';

/**
 * The site workspace tabs.
 *
 * A site is where the work happens: the equipment installed there, the networks it sits in,
 * the cables between it, the files that describe it, and the connector that keeps the record
 * honest. Those screens exist already and each one filters by `?siteId=`, so the strip links
 * to them instead of re-implementing them here. As a screen moves inside the site route it
 * keeps its place in this strip, which is why the tab list lives in one file.
 *
 * A tab whose screen cannot filter by site yet is deliberately absent: a tab that opens the
 * tenant-wide list would look like the site's own list and lie about what is on the site.
 */
export type SiteTab =
  | 'overview'
  | 'assets'
  | 'locations'
  | 'networks'
  | 'connections'
  | 'documents'
  | 'projects'
  | 'work'
  | 'report'
  | 'router'
  | 'connector';

const TABS: { key: SiteTab; label: string }[] = [
  { key: 'overview', label: 'Overview' },
  { key: 'assets', label: 'Assets' },
  { key: 'locations', label: 'Locations' },
  { key: 'networks', label: 'Networks' },
  { key: 'connections', label: 'Connections' },
  { key: 'documents', label: 'Documents' },
  { key: 'projects', label: 'Projects' },
  { key: 'work', label: 'Work' },
  { key: 'report', label: 'Report' },
  { key: 'router', label: 'Router' },
  { key: 'connector', label: 'Connector machine' },
];

function hrefFor(siteId: string, tab: SiteTab): string {
  switch (tab) {
    case 'overview':
      return `/sites/${siteId}`;
    case 'assets':
      return `/assets?siteId=${siteId}`;
    case 'locations':
      return `/locations?siteId=${siteId}`;
    case 'networks':
      return `/networks?siteId=${siteId}`;
    case 'connections':
      return `/connections?siteId=${siteId}`;
    case 'documents':
      return `/documents?siteId=${siteId}`;
    case 'projects':
      return `/projects?siteId=${siteId}`;
    case 'work':
      return `/work?siteId=${siteId}`;
    case 'report':
      return `/sites/${siteId}/report`;
    case 'router':
      return `/sites/${siteId}/router`;
    case 'connector':
      return `/sites/${siteId}/connector`;
  }
}

export function SiteTabs({ siteId, active }: { siteId: string; active: SiteTab }) {
  return (
    <nav className="tabs" aria-label="This site">
      {TABS.map((tab) => (
        <Link key={tab.key} href={hrefFor(siteId, tab.key)} aria-current={tab.key === active ? 'page' : undefined}>
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
