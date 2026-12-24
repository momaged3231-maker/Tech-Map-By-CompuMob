'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { apiFetch } from '../../lib/session-client';
import { readApiError, usePagedApi } from '../../lib/use-api';
import { EntityPicker, useEntityPicker } from '../../components/entity-picker';
import { ArchiveButton } from '../../components/archive-button';
import { Pager } from '../../components/pager';
import { SearchBox } from '../../components/search-box';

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

export default function ProjectsPage() {
  const customers = useEntityPicker<Customer>('/api/v1/customers');
  const [query, setQuery] = useState('');
  const [includeArchived, setIncludeArchived] = useState(false);
  const projects = usePagedApi<Project>(`/api/v1/projects?q=${encodeURIComponent(query)}${includeArchived ? '&includeArchived=true' : ''}`);

  const [customerId, setCustomerId] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [message, setMessage] = useState('');

  const [selected, setSelected] = useState<Project | null>(null);
  const availableSites = useEntityPicker<Site>(
    selected ? `/api/v1/sites?customerId=${selected.customerId}` : null,
  );
  const [siteId, setSiteId] = useState('');
  const [renameTo, setRenameTo] = useState('');

  // The sites linked to the selected project, one page at a time.
  const projectSites = usePagedApi<Site>(selected ? `/api/v1/projects/${selected.id}/sites` : null);

  useEffect(() => {
    const first = customers.data?.[0];
    if (!customerId && first) setCustomerId(first.id);
  }, [customers.data, customerId]);

  // Selecting a project only resets the panel: the linked sites come from the paged
  // endpoint and the customer's sites from the searched picker below.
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

  const failure = customers.error || projects.error;
  const busy = customers.busy || projects.busy;

  return (
    <main>
      <h1>Projects</h1>

      {customers.needsMfa || projects.needsMfa ? (
        <p role="alert">
          Your role needs two-factor authentication before it can change anything. <Link href="/mfa">Set up or verify</Link>.
        </p>
      ) : null}

      {customers.needsSignIn || projects.needsSignIn ? (
        <p role="alert">
          You are signed out. <Link href="/signin">Sign in</Link>.
        </p>
      ) : null}

      {failure ? (
        <p role="alert" style={{ color: '#b91c1c' }}>
          {failure}{' '}
          {customers.canRetry || projects.canRetry ? (
            <button
              type="button"
              onClick={() => {
                customers.reload();
                projects.reload();
              }}
            >
              Try again
            </button>
          ) : null}
        </p>
      ) : null}

      {message ? (
        <p role="alert" style={{ color: '#b91c1c' }}>
          {message}
        </p>
      ) : null}

      <form onSubmit={onCreate}>
        <label htmlFor="customer">Customer</label>{' '}
        <EntityPicker
          id="customer"
          label="Customer"
          source={customers}
          value={customerId}
          onChange={setCustomerId}
        />{' '}
        <label htmlFor="name">New project</label>{' '}
        <input id="name" value={name} onChange={(event) => setName(event.target.value)} maxLength={200} />{' '}
        <input
          aria-label="Description"
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          maxLength={2000}
          placeholder="Description (optional)"
        />{' '}
        <button type="submit">Add</button>
      </form>

      {busy ? (
        <p>Loading…</p>
      ) : (projects.data ?? []).length === 0 ? (
        <p>No projects yet.</p>
      ) : (
        <ul>
          {(projects.data ?? []).map((project) => (
            <li key={project.id}>
              <ArchiveButton
                resource="project"
                id={project.id}
                archivedAt={project.archivedAt}
                onDone={() => projects.reload()}
                onError={setMessage}
              />{' '}
              {project.name}
              {project.description ? <small> - {project.description}</small> : null}{' '}
              <button type="button" onClick={() => void loadProject(project)}>
                Sites
              </button>
            </li>
          ))}
        </ul>
      )}

      {selected ? (
        <section>
          <h2>{selected.name}</h2>

          <form onSubmit={onRename}>
            <label htmlFor="rename">Rename</label>{' '}
            <input id="rename" value={renameTo} onChange={(event) => setRenameTo(event.target.value)} maxLength={200} />{' '}
            <button type="submit">Save</button>
          </form>

          <h3>Linked sites</h3>
          {(projectSites.data ?? []).length === 0 ? (
            <p>No sites linked yet.</p>
          ) : (
            <ul>
              {(projectSites.data ?? []).map((site) => (
                <li key={site.id}>{site.name}</li>
              ))}
            </ul>
          )}
          <Pager
            page={projectSites.page}
            atFirstPage={projectSites.atFirstPage}
            onNext={projectSites.next}
            onPrevious={projectSites.previous}
          />

          <form onSubmit={onLink}>
            <label htmlFor="site">Link a site of this customer</label>{' '}
            <EntityPicker
              id="site"
              label="Site"
              source={availableSites}
              value={siteId}
              onChange={setSiteId}
              emptyLabel="Choose…"
            />{' '}
            <button type="submit">Link</button>
            <small>Search narrows the list as you type; a site already linked here changes nothing.</small>
          </form>
        </section>
      ) : null}

      <p>
        <Link href="/customers">Customers</Link> · <Link href="/sites">Sites</Link> · <Link href="/locations">Locations</Link> · <Link href="/assets">Assets</Link>
      </p>
      <SearchBox placeholder="Search by name" onSearch={setQuery} />
      <p>
        <label>
          <input
            type="checkbox"
            checked={includeArchived}
            onChange={(event) => setIncludeArchived(event.target.checked)}
          />{' '}
          Show archived
        </label>
      </p>
      <Pager page={projects.page} atFirstPage={projects.atFirstPage} onNext={projects.next} onPrevious={projects.previous} />
    </main>
  );
}
