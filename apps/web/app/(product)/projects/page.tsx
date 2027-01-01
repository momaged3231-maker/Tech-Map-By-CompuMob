'use client';

import { useCallback, useEffect, useState } from 'react';
import { useBreadcrumbs } from '@/components/app-shell';
import { apiFetch } from '@/lib/session-client';
import { readApiError, usePagedApi } from '@/lib/use-api';
import { EntityPicker, useEntityPicker } from '@/components/entity-picker';
import { ArchiveButton } from '@/components/archive-button';
import { Pager } from '@/components/pager';
import { SiteTabs } from '@/components/site-tabs';
import {
  Card,
  CardBody,
  CardHead,
  EmptyState,
  Field,
  LoadingState,
  PageHeader,
  ResourceAlerts,
  SearchInput,
  Segmented,
  StatusPill,
  Toolbar,
} from '@/components/ui';
import { IconPlus, IconProjects } from '@/components/ui/icons';

interface Customer {
  id: string;
  name: string;
}

interface Project {
  id: string;
  customerId: string;
  name: string;
  description: string | null;
  createdAt: string;
  archivedAt: string | null;
}

interface Site {
  id: string;
  customerId: string;
  name: string;
}

const day = (value: string) =>
  new Date(value).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });

/**
 * Projects: a piece of work for one customer, and the sites it touches.
 *
 * The list is the page; picking a project opens one panel beside it rather than pushing a
 * second screen, because linking a site is a one-field action and a full page for it costs
 * the reader their place in the list.
 */
export default function ProjectsPage() {
  useBreadcrumbs([{ label: 'Projects' }]);

  const customers = useEntityPicker<Customer>('/api/v1/customers');
  const [query, setQuery] = useState('');
  const [view, setView] = useState<'active' | 'all'>('active');
  const includeArchived = view === 'all';

  // A link from the site screen arrives with the site already chosen: the list then answers for
  // that site only, and the customer picker follows the site so a new project lands in the right
  // place.
  const [siteFilter, setSiteFilter] = useState('');
  // The query string is read in an effect, so the first list request waits for it: a list that
  // started before the read would show the whole tenant under a site's heading for a moment.
  const [urlRead, setUrlRead] = useState(false);
  const siteLookup = useEntityPicker<Site>(siteFilter ? '/api/v1/sites' : null);
  const filteredSite = siteFilter ? (siteLookup.data ?? []).find((site) => site.id === siteFilter) ?? null : null;

  const projects = usePagedApi<Project>(
    urlRead
      ? `/api/v1/projects?q=${encodeURIComponent(query)}${includeArchived ? '&includeArchived=true' : ''}${
          siteFilter ? `&siteId=${siteFilter}` : ''
        }`
      : null,
  );

  const [customerId, setCustomerId] = useState('');
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [message, setMessage] = useState('');

  const [selected, setSelected] = useState<Project | null>(null);
  const availableSites = useEntityPicker<Site>(
    selected ? `/api/v1/sites?customerId=${selected.customerId}` : null,
  );
  const [siteId, setSiteId] = useState('');
  const [renameTo, setRenameTo] = useState('');

  const projectSites = usePagedApi<Site>(selected ? `/api/v1/projects/${selected.id}/sites` : null);

  useEffect(() => {
    const first = customers.data?.[0];
    if (!customerId && first) setCustomerId(first.id);
  }, [customers.data, customerId]);

  useEffect(() => {
    const requested = new URLSearchParams(window.location.search).get('siteId');
    if (requested) setSiteFilter(requested);
    setUrlRead(true);
  }, []);

  useEffect(() => {
    if (filteredSite?.customerId) setCustomerId(filteredSite.customerId);
  }, [filteredSite]);

  const loadProject = useCallback(async (project: Project) => {
    setSelected(project);
    setSiteId('');
    setRenameTo(project.name);
    setMessage('');
  }, []);

  async function onCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || !customerId) return;
    setMessage('');
    try {
      const response = await apiFetch('/api/v1/projects', {
        method: 'POST',
        body: JSON.stringify({
          customerId,
          name: trimmed,
          description: description.trim() || null,
        }),
      });
      if (response.status === 201) {
        setName('');
        setDescription('');
        setCreating(false);
        setMessage(`Added ${trimmed}.`);
        projects.reload();
        return;
      }
      const problem = await readApiError(response);
      setMessage(
        problem.code === 'PERMISSION_DENIED'
          ? 'Your role cannot create projects.'
          : (problem.message ?? 'Could not create the project.'),
      );
    } catch {
      setMessage('The API did not answer. Try again in a moment.');
    }
  }

  async function onRename(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    const trimmed = renameTo.trim();
    if (!trimmed) return;
    setMessage('');
    try {
      const response = await apiFetch(`/api/v1/projects/${selected.id}`, {
        method: 'PUT',
        body: JSON.stringify({ name: trimmed }),
      });
      if (!response.ok) {
        const problem = await readApiError(response);
        setMessage(
          problem.code === 'PERMISSION_DENIED'
            ? 'Your role cannot change projects.'
            : (problem.message ?? 'Could not rename the project.'),
        );
        return;
      }
      projects.reload();
      setMessage('Renamed.');
    } catch {
      setMessage('The API did not answer. Try again in a moment.');
    }
  }

  async function onLink(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || !siteId) return;
    setMessage('');
    try {
      const response = await apiFetch(`/api/v1/projects/${selected.id}/sites`, {
        method: 'POST',
        body: JSON.stringify({ siteId }),
      });
      if (!response.ok) {
        const problem = await readApiError(response);
        setMessage(
          problem.code === 'PERMISSION_DENIED'
            ? 'Your role cannot change projects.'
            : (problem.message ?? 'Could not link the site.'),
        );
        return;
      }
      setSiteId('');
      projectSites.reload();
    } catch {
      setMessage('The API did not answer. Try again in a moment.');
    }
  }

  const rows = projects.data ?? [];
  const customerName = (id: string) => (customers.data ?? []).find((row) => row.id === id)?.name ?? '—';

  return (
    <>
      <PageHeader
        title="Projects"
        subtitle="A project is one piece of work for one customer, and the sites it touches."
        actions={
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => setCreating((open) => !open)}
            aria-expanded={creating}
            disabled={!customerId}
          >
            <IconPlus size={15} /> New project
          </button>
        }
      />

      {filteredSite ? <SiteTabs siteId={filteredSite.id} active="projects" /> : null}

      {creating ? (
        <Card>
          <CardHead title="Add a project" sub={filteredSite ? `For ${filteredSite.name}` : undefined} />
          <CardBody>
            <form onSubmit={onCreate} className="form-grid">
              <Field label="Customer" htmlFor="project-customer">
                <EntityPicker
                  id="project-customer"
                  label="Customer"
                  source={customers}
                  value={customerId}
                  onChange={setCustomerId}
                />
              </Field>
              <Field label="Project name" htmlFor="project-name">
                <input
                  id="project-name"
                  className="input"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  maxLength={200}
                  placeholder="e.g. CCTV upgrade, phase 2"
                />
              </Field>
              <Field label="Description" htmlFor="project-description" hint="Optional.">
                <input
                  id="project-description"
                  className="input"
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  maxLength={2000}
                />
              </Field>
              <div className="row">
                <button type="submit" className="btn btn--primary">
                  Add project
                </button>
                <button type="button" className="btn btn--ghost" onClick={() => setCreating(false)}>
                  Cancel
                </button>
              </div>
            </form>
          </CardBody>
        </Card>
      ) : null}

      {message ? (
        <p className="toast" role="status">
          {message}
        </p>
      ) : null}

      <Toolbar>
        <SearchInput inline value={query} onChange={setQuery} placeholder="Search projects" />
        <Segmented
          label="Which projects"
          value={view}
          onChange={setView}
          options={[
            { value: 'active', label: 'Active' },
            { value: 'all', label: 'All' },
          ]}
        />
        <div className="toolbar__end">
          <span className="small muted">{projects.busy ? 'Loading…' : `${rows.length} shown`}</span>
        </div>
      </Toolbar>

      <div className={selected ? 'grid grid--sidebar' : undefined}>
        <Card>
          <CardHead title={filteredSite ? `Projects at ${filteredSite.name}` : 'Projects'} />
          <ResourceAlerts resource={projects} what="projects" />

          {projects.busy ? (
            <LoadingState label="Loading projects" rows={2} />
          ) : projects.blocked ? null : rows.length === 0 ? (
            <EmptyState
              icon={<IconProjects size={18} />}
              title={
                query.trim()
                  ? 'No projects match this search'
                  : filteredSite
                    ? `No projects at ${filteredSite.name} yet`
                    : 'No projects yet'
              }
              action={
                <button type="button" className="btn btn--primary" onClick={() => setCreating(true)}>
                  <IconPlus size={15} /> Add the first project
                </button>
              }
            >
              {query.trim()
                ? 'Try a shorter search, or switch to All to include archived projects.'
                : filteredSite
                  ? 'A project shows here once it is linked to this site. Create one, then link this site to it.'
                  : 'A project groups the work you do on a customer, across their sites.'}
            </EmptyState>
          ) : (
            <>
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th scope="col">Project</th>
                      <th scope="col">Customer</th>
                      <th scope="col">Added</th>
                      <th scope="col">Status</th>
                      <th scope="col" className="table__actions">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((project) => (
                      <tr key={project.id} aria-selected={selected?.id === project.id}>
                        <th scope="row" data-label="Project">
                          {project.name}
                          {project.description ? (
                            <span className="small muted" style={{ display: 'block', fontWeight: 400 }}>
                              {project.description}
                            </span>
                          ) : null}
                        </th>
                        <td data-label="Customer" className="muted">
                          {customerName(project.customerId)}
                        </td>
                        <td data-label="Added" className="muted nowrap">
                          {day(project.createdAt)}
                        </td>
                        <td data-label="Status">
                          <StatusPill status={project.archivedAt ? 'archived' : 'active'} />
                        </td>
                        <td data-label="Actions" className="table__actions">
                          <span className="row" style={{ justifyContent: 'flex-end', flexWrap: 'nowrap' }}>
                            <button
                              type="button"
                              className="btn btn--sm btn--primary"
                              onClick={() => void loadProject(project)}
                            >
                              Sites
                            </button>
                            <ArchiveButton
                              resource="project"
                              id={project.id}
                              archivedAt={project.archivedAt}
                              onDone={() => projects.reload()}
                              onError={setMessage}
                            />
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="card__foot">
                <Pager
                  page={projects.page}
                  atFirstPage={projects.atFirstPage}
                  onNext={projects.next}
                  onPrevious={projects.previous}
                />
              </div>
            </>
          )}
        </Card>

        {selected ? (
          <div className="stack">
            <Card>
              <CardHead
                title={selected.name}
                sub="Rename this project"
                actions={
                  <button type="button" className="btn btn--sm btn--ghost" onClick={() => setSelected(null)}>
                    Close
                  </button>
                }
              />
              <CardBody>
                <form onSubmit={onRename} className="form-grid">
                  <Field label="Name" htmlFor="project-rename">
                    <input
                      id="project-rename"
                      className="input"
                      value={renameTo}
                      onChange={(event) => setRenameTo(event.target.value)}
                      maxLength={200}
                    />
                  </Field>
                  <button type="submit" className="btn">
                    Save
                  </button>
                </form>
              </CardBody>
            </Card>

            <Card>
              <CardHead title="Linked sites" sub={`${(projectSites.data ?? []).length} on this page`} />
              {projectSites.busy ? (
                <LoadingState label="Loading sites" rows={1} />
              ) : (projectSites.data ?? []).length === 0 ? (
                <EmptyState title="No sites linked yet">
                  Link the sites this project covers, so the work has somewhere to happen.
                </EmptyState>
              ) : (
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th scope="col">Site</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(projectSites.data ?? []).map((site) => (
                        <tr key={site.id}>
                          <th scope="row" data-label="Site">
                            {site.name}
                          </th>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <CardBody>
                <form onSubmit={onLink} className="form-grid">
                  <Field label="Link a site of this customer" htmlFor="project-site">
                    <EntityPicker
                      id="project-site"
                      label="Site"
                      source={availableSites}
                      value={siteId}
                      onChange={setSiteId}
                      emptyLabel="Choose…"
                    />
                  </Field>
                  <button type="submit" className="btn">
                    Link site
                  </button>
                </form>
                <p className="small muted" style={{ marginTop: 8 }}>
                  The search narrows the list as you type. A site already linked here changes nothing.
                </p>
              </CardBody>
            </Card>
          </div>
        ) : null}
      </div>
    </>
  );
}
