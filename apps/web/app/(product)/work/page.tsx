'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import type { SiteSummary } from '@techmap/contracts';
import { useBreadcrumbs } from '@/components/app-shell';
import {
  Card,
  CardBody,
  CardHead,
  EmptyState,
  Field,
  LoadingState,
  PageHeader,
  ResourceAlerts,
  Segmented,
} from '@/components/ui';
import { IconCheck, IconPlus } from '@/components/ui/icons';
import { EntityPicker, useEntityPicker } from '@/components/entity-picker';
import { apiFetch } from '@/lib/session-client';
import { readApiError, useApi } from '@/lib/use-api';

interface Fault {
  id: string;
  siteId: string;
  siteName: string;
  projectId: string | null;
  projectName: string | null;
  assetId: string | null;
  assetTag: string | null;
  assetName: string | null;
  symptom: string;
  openedAt: string;
  closedAt: string | null;
  closedByVisitId: string | null;
  alertId: string | null;
  createdByEmail: string | null;
}

interface Visit {
  id: string;
  siteId: string;
  siteName: string;
  projectId: string | null;
  projectName: string | null;
  technicianEmail: string | null;
  performedOn: string;
  summary: string;
}

const day = (iso: string) => iso.slice(0, 10);
const today = () => new Date().toISOString().slice(0, 10);

/**
 * The work: what is wrong, and what was done about it.
 *
 * A fault is opened from an alert on the alerts screen, and it is closed by a
 * visit - never by a status change. The two lists are the product's answer to "what is still
 * broken" and "what have we actually been to", which is the pair of questions a maintenance
 * customer asks that a documentation tool cannot answer.
 */
export default function WorkPage() {
  // The site's own Work tab opens this screen with the site in the address, so the site is
  // known before a word is typed: same screen, one fewer question. Without it the screen is
  // the whole company's work, which is what the sidebar entry is for. The address is read in
  // an effect rather than with useSearchParams so the page stays statically renderable.
  const [scopedSiteId, setScopedSiteId] = useState('');

  useBreadcrumbs([{ label: 'Work' }]);

  const [status, setStatus] = useState<'open' | 'all'>('open');
  const scope = scopedSiteId ? `&siteId=${scopedSiteId}` : '';
  const faults = useApi<Fault[]>(`/api/v1/faults?status=${status === 'open' ? 'open' : 'all'}${scope}`);
  const visits = useApi<Visit[]>(scopedSiteId ? `/api/v1/visits?siteId=${scopedSiteId}` : '/api/v1/visits');
  const sites = useApi<SiteSummary[]>('/api/v1/sites');

  const [siteId, setSiteId] = useState('');
  // The project the work belongs to. Optional, and only from the projects linked to the
  // site the visit is for, because that link is what makes a project reach a site.
  const [projectId, setProjectId] = useState('');
  const [performedOn, setPerformedOn] = useState(today());
  const [summary, setSummary] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [closingWith, setClosingWith] = useState<Record<string, string>>({});

  const projects = useEntityPicker<{ id: string; name: string }>(siteId ? `/api/v1/projects?siteId=${siteId}` : null);

  // A different site is a different project list: the pick belonged to the old one.
  useEffect(() => {
    setProjectId('');
  }, [siteId]);

  // The address decides the site once, on arrival: opening the tab for another site is a new
  // arrival, so there is nothing to keep in step afterwards.
  useEffect(() => {
    const fromAddress = new URLSearchParams(window.location.search).get('siteId') ?? '';
    if (!fromAddress) return;
    setScopedSiteId(fromAddress);
    setSiteId(fromAddress);
  }, []);

  const faultRows = faults.data ?? [];
  const visitRows = visits.data ?? [];
  const siteRows = sites.data ?? [];

  async function recordVisit() {
    setBusy(true);
    setMessage('');
    try {
      const response = await apiFetch('/api/v1/visits', {
        method: 'POST',
        body: JSON.stringify({ siteId, projectId: projectId || undefined, performedOn, summary }),
      });
      if (response.ok) {
        setSummary('');
        setProjectId('');
        visits.reload();
        setMessage('Visit recorded.');
        return;
      }
      const problem = await readApiError(response);
      setMessage(problem.message ?? 'That did not work. Try again.');
    } catch {
      setMessage('The API did not answer. Try again in a moment.');
    } finally {
      setBusy(false);
    }
  }

  async function closeFault(fault: Fault) {
    const visitId = closingWith[fault.id];
    if (!visitId) {
      setMessage('Pick the visit that fixed it before closing the fault.');
      return;
    }
    setBusy(true);
    setMessage('');
    try {
      const response = await apiFetch(`/api/v1/faults/${fault.id}/close`, {
        method: 'POST',
        body: JSON.stringify({ visitId }),
      });
      if (response.ok) {
        faults.reload();
        setMessage('Fault closed.');
        return;
      }
      const problem = await readApiError(response);
      setMessage(problem.message ?? 'That did not work. Try again.');
    } catch {
      setMessage('The API did not answer. Try again in a moment.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Work"
        subtitle={
          scopedSiteId
            ? 'What is still broken at this site, and what has been done about it. A fault is closed by the visit that fixed it, not by changing a status.'
            : 'What is still broken, and what has been done about it. A fault is closed by the visit that fixed it, not by changing a status.'
        }
      />

      {message ? (
        <div className="alert alert--info" role="status">
          <div className="alert__body">{message}</div>
        </div>
      ) : null}

      <Card>
        <CardHead
          title={status === 'open' ? 'Open faults' : 'Every fault'}
          sub="An alert turned into a fault in one action lands here with the alert's own numbers."
          actions={
            <Segmented
              label="Which faults"
              value={status}
              onChange={setStatus}
              options={[
                { value: 'open', label: 'Open' },
                { value: 'all', label: 'All' },
              ]}
            />
          }
        />
        <ResourceAlerts resource={faults} what="the faults" />
        {faults.busy ? (
          <LoadingState label="Loading the faults" rows={2} />
        ) : faults.blocked ? null : faultRows.length === 0 ? (
          <EmptyState icon={<IconCheck size={18} />} title={status === 'open' ? 'Nothing is open' : 'No faults yet'}>
            {status === 'open'
              ? 'No open faults. An alert on the alerts screen turns into a fault in one press, and it appears here until a visit closes it.'
              : 'A fault is opened from an alert. Nothing else opens one yet.'}
          </EmptyState>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Opened</th>
                  <th scope="col">Symptom</th>
                  <th scope="col">Device</th>
                  <th scope="col">Site</th>
                  <th scope="col">Project</th>
                  <th scope="col">State</th>
                </tr>
              </thead>
              <tbody>
                {faultRows.map((fault) => {
                  const siteVisits = visitRows.filter((visit) => visit.siteId === fault.siteId);
                  return (
                    <tr key={fault.id}>
                      <td data-label="Opened" className="mono muted nowrap">
                        {day(fault.openedAt)}
                      </td>
                      <td data-label="Symptom">{fault.symptom}</td>
                      <td data-label="Device">
                        {fault.assetId ? (
                          <Link href={`/assets/${fault.assetId}`}>
                            {fault.assetTag} {fault.assetName}
                          </Link>
                        ) : (
                          <span className="muted">The whole site</span>
                        )}
                      </td>
                      <td data-label="Site">
                        <Link href={`/sites/${fault.siteId}`}>{fault.siteName}</Link>
                      </td>
                      <td data-label="Project">
                        {fault.projectName ?? <span className="muted">No project</span>}
                      </td>
                      <td data-label="State">
                        {fault.closedAt ? (
                          <span className="muted">Closed {day(fault.closedAt)}</span>
                        ) : siteVisits.length === 0 ? (
                          <span className="small muted">Record a visit for this site to close it</span>
                        ) : (
                          <div className="toolbar">
                            <select
                              aria-label={`Visit that closed ${fault.symptom}`}
                              value={closingWith[fault.id] ?? ''}
                              onChange={(event) =>
                                setClosingWith((current) => ({ ...current, [fault.id]: event.target.value }))
                              }
                            >
                              <option value="">Choose the visit…</option>
                              {siteVisits.map((visit) => (
                                <option key={visit.id} value={visit.id}>
                                  {day(visit.performedOn)} · {visit.summary.slice(0, 60)}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              className="btn btn--sm btn--primary"
                              disabled={busy}
                              onClick={() => closeFault(fault)}
                            >
                              Close
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card>
        <CardHead title="Record a visit" sub="Who went, when, and what was done. A visit is what closes a fault." />
        <CardBody>
          <div className="grid grid--2">
            <Field label="Site" htmlFor="visit-site">
              {scopedSiteId ? (
                <input
                  id="visit-site"
                  className="input"
                  value={siteRows.find((site) => site.id === scopedSiteId)?.name ?? 'This site'}
                  readOnly
                />
              ) : (
                <select id="visit-site" value={siteId} onChange={(event) => setSiteId(event.target.value)}>
                  <option value="">Choose a site…</option>
                  {siteRows.map((site) => (
                    <option key={site.id} value={site.id}>
                      {site.name}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field label="Day of the visit" htmlFor="visit-date">
              <input
                id="visit-date"
                type="date"
                value={performedOn}
                onChange={(event) => setPerformedOn(event.target.value)}
              />
            </Field>
          </div>
          <Field
            label="Project"
            htmlFor="visit-project"
            hint="Only the projects linked to this site. Leave it blank for routine work that belongs to no job."
          >
            <EntityPicker
              id="visit-project"
              label="Project"
              source={projects}
              value={projectId}
              onChange={setProjectId}
              emptyLabel="No project"
            />
          </Field>
          <Field label="What was done" htmlFor="visit-summary">
            <textarea
              id="visit-summary"
              rows={3}
              value={summary}
              onChange={(event) => setSummary(event.target.value)}
              placeholder="Replaced the camera's injector, checked the switch port, camera answering again."
            />
          </Field>
          <button
            type="button"
            className="btn btn--primary"
            disabled={busy || !siteId || summary.trim() === ''}
            onClick={recordVisit}
          >
            <IconPlus size={14} /> Record the visit
          </button>
        </CardBody>
      </Card>

      <Card>
        <CardHead title="Visits" sub="Newest first. Every visit is a record of somebody going to a site." />
        <ResourceAlerts resource={visits} what="the visits" />
        {visits.busy ? (
          <LoadingState label="Loading the visits" rows={2} />
        ) : visits.blocked ? null : visitRows.length === 0 ? (
          <EmptyState icon={<IconCheck size={18} />} title="No visits recorded yet">
            A visit is what closes a fault, and it is also the record of routine work that fixed
            nothing because nothing was broken.
          </EmptyState>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Day</th>
                  <th scope="col">Site</th>
                  <th scope="col">Project</th>
                  <th scope="col">Who</th>
                  <th scope="col">What was done</th>
                </tr>
              </thead>
              <tbody>
                {visitRows.map((visit) => (
                  <tr key={visit.id}>
                    <td data-label="Day" className="mono nowrap">
                      {day(visit.performedOn)}
                    </td>
                    <td data-label="Site">
                      <Link href={`/sites/${visit.siteId}`}>{visit.siteName}</Link>
                    </td>
                    <td data-label="Project">
                      {visit.projectName ?? <span className="muted">No project</span>}
                    </td>
                    <td data-label="Who" className="muted">
                      {visit.technicianEmail ?? 'unknown'}
                    </td>
                    <td data-label="What was done">{visit.summary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
