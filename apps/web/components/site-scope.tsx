'use client';

import { useEffect, useState } from 'react';
import { EntityPicker, useEntityPicker } from './entity-picker';
import { Field } from './ui';

export interface ScopeCustomer {
  id: string;
  name: string;
}

export interface ScopeSite {
  id: string;
  customerId: string;
  name: string;
}

/**
 * The customer and site scope that six screens share.
 *
 * The screens used to open on the first site in the list, which is how a customer with two
 * sites saw "nothing here" on the one that happened to sort first. Where the API can list
 * across sites, the scope now opens on **All sites**, so the first look shows everything the
 * reader has. Where the API needs one site (locations), the scope still opens on a site, and
 * the screen's empty state offers the others instead of explaining the default in prose.
 */
export function useSiteScope({ allSites = true }: { allSites?: boolean } = {}) {
  const customers = useEntityPicker<ScopeCustomer>('/api/v1/customers');
  const sites = useEntityPicker<ScopeSite>('/api/v1/sites');
  const [customerId, setCustomerId] = useState('');
  const [siteId, setSiteId] = useState('');
  const [defaultsApplied, setDefaultsApplied] = useState(false);

  /**
   * A scope nobody chose is a scope that hides things.
   *
   * This used to select the first customer, and then the first site under it, so a tenant with
   * two customers opened every list filtered to whichever name sorted first - and a page that
   * looked empty was a page filtered, not a page without records. Nothing is selected now
   * unless the address asks for it: `?siteId=` (or `?customerId=`) is honoured, everything else
   * opens on All.
   */
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const fromUrlSite = params.get('siteId') ?? '';
    const fromUrlCustomer = params.get('customerId') ?? '';
    if (fromUrlCustomer) setCustomerId(fromUrlCustomer);
    if (fromUrlSite) setSiteId(fromUrlSite);
    setDefaultsApplied(true);
  }, []);

  useEffect(() => {
    // Only a screen that cannot work across sites (locations) needs one picked for it, and
    // only after the address has had its say.
    if (allSites || !defaultsApplied) return;
    const first = (sites.data ?? []).find((site) => !customerId || site.customerId === customerId);
    if (!siteId && first) setSiteId(first.id);
  }, [sites.data, customerId, siteId, allSites, defaultsApplied]);

  const siteOptions = (sites.data ?? []).filter((site) => !customerId || site.customerId === customerId);
  const chosenSite = siteOptions.find((site) => site.id === siteId) ?? null;

  return {
    customers,
    sites,
    customerId,
    setCustomerId,
    siteId,
    setSiteId,
    siteOptions,
    chosenSite,
    /** The `?siteId=` fragment a list endpoint needs, empty when scoped to all sites. */
    siteQuery: siteId ? `siteId=${siteId}&` : '',
  };
}

export function SiteScopeFields({
  scope,
  allSites,
}: {
  scope: ReturnType<typeof useSiteScope>;
  allSites?: boolean;
}) {
  return (
    <>
      <Field label="Customer" htmlFor="scope-customer">
        <EntityPicker
          id="scope-customer"
          label="Customer"
          source={scope.customers}
          value={scope.customerId}
          onChange={(next) => {
            scope.setCustomerId(next);
            scope.setSiteId('');
          }}
          emptyLabel={allSites ? 'All customers' : undefined}
        />
      </Field>
      <Field label="Site" htmlFor="scope-site">
        <EntityPicker
          id="scope-site"
          label="Site"
          source={{ ...scope.sites, data: scope.siteOptions }}
          value={scope.siteId}
          onChange={scope.setSiteId}
          emptyLabel={allSites ? 'All sites' : undefined}
        />
      </Field>
    </>
  );
}
