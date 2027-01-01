'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import type { SiteSummary } from '@techmap/contracts';
import { useBreadcrumbs } from '@/components/app-shell';
import { SiteTabs } from '@/components/site-tabs';
import {
  Badge,
  Card,
  CardBody,
  CardHead,
  EmptyState,
  LoadingState,
  PageHeader,
  ResourceAlerts,
} from '@/components/ui';
import { IconAssets } from '@/components/ui/icons';
import { apiFetch } from '@/lib/session-client';
import { readApiError, useApi } from '@/lib/use-api';

interface Candidate {
  id: string;
  deviceKey: string;
  seen: {
    assetTag: string | null;
    serialNumber: string | null;
    macAddress: string | null;
    sysName: string | null;
    sysDescr: string | null;
    vendor: string | null;
    model: string | null;
    /** The name the device gave itself, when a probe got one. */
    name: string | null;
    /** Every fact the scan found with where it came from, as the agent wrote it. */
    evidence: string | null;
    lastAddress: string | null;
    firstSeenAt: string;
    lastSeenAt: string;
    observationCount: number;
  };
  suggestion: {
    assetId: string;
    reason: string;
    documented: { assetTag: string | null; name: string | null; serialNumber: string | null };
  } | null;
}

const when = (value: string) => new Date(value).toLocaleString();

/**
 * What a scan found, and the place a person turns it into knowledge.
 *
 * The distinction this screen exists for is between "we saw something" and "we know this".
 * A candidate is evidence: a device answered, on this site, this many times, between these
 * two times. Nothing here writes to a documented field by itself; the three actions are the
 * only way across, they need the write permission, and the record keeps who decided.
 *
 * When the scan and the record disagree - a serial that changed, a tag that moved - the
 * disagreement is shown rather than resolved quietly, because that is the moment the person
 * deciding needs to know.
 */
export default function DiscoveryReviewPage() {
  // The site comes from the address: this is a screen inside a site, not a site picker.
  const params = useParams<{ siteId: string }>();
  const siteId = typeof params?.siteId === 'string' ? params.siteId : '';

  const site = useApi<SiteSummary>(siteId ? `/api/v1/sites/${siteId}` : null);
  const candidates = useApi<Candidate[]>(
    siteId ? `/api/v1/discovery/candidates?siteId=${siteId}` : null,
  );

  const [message, setMessage] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [newName, setNewName] = useState<Record<string, string>>({});

  useBreadcrumbs([
    { label: 'Sites', href: '/sites' },
    { label: site.data?.name ?? 'Site', href: `/sites/${siteId}` },
    { label: 'Found by a scan' },
  ]);

  async function act(candidateId: string, body: Record<string, unknown>, path: string) {
    setBusyId(candidateId);
    setMessage('');
    try {
      const response = await apiFetch(`/api/v1/discovery/candidates/${candidateId}/${path}`, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      if (response.ok) {
        candidates.reload();
        return;
      }
      const problem = await readApiError(response);
      setMessage(
        problem.code === 'PERMISSION_DENIED'
          ? 'Your role can see what a scan found, but not accept it. Ask a manager or an owner.'
          : (problem.message ?? 'That did not work. Try again.'),
      );
    } catch {
      setMessage('The API did not answer. Try again in a moment.');
    } finally {
      setBusyId(null);
    }
  }

  const rows = candidates.data ?? [];

  return (
    <>
      <PageHeader
        title="Found by a scan"
        subtitle="Devices the connector saw on this site that are not documented yet. Nothing here is part of the record until someone accepts it, and the record keeps who did."
        actions={
          <>
            <Link className="btn" href={`/sites/${siteId}/connector`}>
              Connector panel
            </Link>
            <Link className="btn" href={`/sites/${siteId}`}>
              Open the site
            </Link>
          </>
        }
      />

      <SiteTabs siteId={siteId} active="discovery" />

      <ResourceAlerts resource={candidates} what="what the scan found" />

      {message ? (
        <div className="alert alert--error" role="alert">
          <div className="alert__body">{message}</div>
        </div>
      ) : null}

      {candidates.busy ? (
        <LoadingState label="Loading what the scan found" rows={3} />
      ) : candidates.blocked ? null : rows.length === 0 ? (
        <Card>
          <EmptyState
            icon={<IconAssets size={18} />}
            title="Nothing waiting for review"
            action={
              <Link className="btn" href={`/sites/${siteId}/connector`}>
                Open the connector panel
              </Link>
            }
          >
            When the connector scans this site, any device it sees that is not already
            documented appears here for someone to accept or set aside. An empty list means
            every device the scan found has been dealt with, or that no scan has run yet.
          </EmptyState>
        </Card>
      ) : (
        <Card>
          <CardHead
            title="Waiting for a decision"
            sub={`${rows.length} ${rows.length === 1 ? 'device' : 'devices'} on ${site.data?.name ?? 'this site'}, newest evidence first.`}
          />
          <CardBody>
            <ul className="review-list">
              {rows.map((candidate) => {
                const seen = candidate.seen;
                const suggestion = candidate.suggestion;
                const disagreements = suggestion
                  ? [
                      seen.serialNumber &&
                      suggestion.documented.serialNumber &&
                      seen.serialNumber !== suggestion.documented.serialNumber
                        ? `serial: the scan says ${seen.serialNumber}, the record says ${suggestion.documented.serialNumber}`
                        : null,
                      seen.assetTag &&
                      suggestion.documented.assetTag &&
                      seen.assetTag.toLowerCase() !== suggestion.documented.assetTag.toLowerCase()
                        ? `asset tag: the scan says ${seen.assetTag}, the record says ${suggestion.documented.assetTag}`
                        : null,
                    ].filter((line): line is string => line !== null)
                  : [];

                return (
                  <li key={candidate.id} className="review-item">
                    <div className="review-head">
                      <p className="review-title">
                        {seen.name ??
                          seen.sysName ??
                          ([seen.vendor, seen.model].filter(Boolean).join(' ') || null) ??
                          seen.macAddress ??
                          candidate.deviceKey}
                      </p>
                      <Badge tone="muted">
                        seen {seen.observationCount} {seen.observationCount === 1 ? 'time' : 'times'}
                      </Badge>
                    </div>

                    <p className="review-seen">
                      {[seen.vendor, seen.model].filter(Boolean).join(' ') || 'No vendor or model'}
                      {seen.lastAddress ? `, at ${seen.lastAddress}` : ''}
                      {seen.serialNumber ? `, serial ${seen.serialNumber}` : ''}
                      {seen.macAddress ? `, MAC ${seen.macAddress}` : ''}
                      {seen.assetTag ? `, tag ${seen.assetTag}` : ''}
                    </p>
                    <p className="review-seen">
                      First seen {when(seen.firstSeenAt)}, last seen {when(seen.lastSeenAt)}.
                    </p>
                    {seen.evidence ? (
                      <p className="review-seen">
                        What the scan saw, and where each fact came from: {seen.evidence}.
                      </p>
                    ) : null}

                    {suggestion ? (
                      <p className="review-suggestion">
                        Probably{' '}
                        <Link href={`/assets/${suggestion.assetId}`}>
                          {suggestion.documented.name ??
                            suggestion.documented.assetTag ??
                            'an existing asset'}
                        </Link>{' '}
                        because the {suggestion.reason} matches.
                        {disagreements.length > 0 ? (
                          <span className="review-disagreement">
                            {' '}
                            They disagree: {disagreements.join('; ')}.
                          </span>
                        ) : null}
                      </p>
                    ) : (
                      <p className="review-suggestion">No documented asset matches this device yet.</p>
                    )}

                    <div className="review-actions">
                      {suggestion ? (
                        <button
                          type="button"
                          className="btn btn--sm btn--primary"
                          disabled={busyId === candidate.id}
                          onClick={() => void act(candidate.id, { assetId: suggestion.assetId }, 'accept')}
                        >
                          This is that asset
                        </button>
                      ) : null}
                      <input
                        className="input review-name"
                        aria-label={`Name for a new asset from ${seen.sysName ?? candidate.deviceKey}`}
                        placeholder="Name for a new asset"
                        value={newName[candidate.id] ?? ''}
                        onChange={(event) =>
                          setNewName((current) => ({ ...current, [candidate.id]: event.target.value }))
                        }
                        maxLength={200}
                      />
                      <button
                        type="button"
                        className="btn btn--sm"
                        disabled={busyId === candidate.id || !(newName[candidate.id] ?? '').trim()}
                        onClick={() =>
                          void act(
                            candidate.id,
                            {
                              createAsset: {
                                name: (newName[candidate.id] ?? '').trim(),
                                assetTag: seen.assetTag,
                              },
                            },
                            'accept',
                          )
                        }
                      >
                        Create an asset from this
                      </button>
                      <button
                        type="button"
                        className="btn btn--sm btn--ghost"
                        disabled={busyId === candidate.id}
                        onClick={() => void act(candidate.id, { note: null }, 'ignore')}
                      >
                        Set aside
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </CardBody>
        </Card>
      )}
    </>
  );
}
