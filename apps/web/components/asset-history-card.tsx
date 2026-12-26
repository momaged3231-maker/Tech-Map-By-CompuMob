'use client';

import {
  Badge,
  Card,
  CardHead,
  EmptyState,
  LoadingState,
  ResourceAlerts,
} from '@/components/ui';
import { IconAudit } from '@/components/ui/icons';
import { useApi } from '@/lib/use-api';

type Source = 'audit' | 'alert' | 'discovery';

interface HistoryEntry {
  id: string;
  at: string;
  source: Source;
  title: string;
  code: string | null;
  detail: string | null;
  actorEmail: string | null;
  open: boolean;
}

interface History {
  discovery: {
    firstSeenAt: string | null;
    lastSeenAt: string | null;
    missingSince: string | null;
    scansSeen: number;
    neverSeen: boolean;
  };
  timeline: HistoryEntry[];
}

const when = (iso: string) => `${iso.slice(0, 10)} ${iso.slice(11, 16)}`;

const SOURCE_LABEL: Record<Source, string> = {
  audit: 'Record',
  alert: 'Alert',
  discovery: 'Scan',
};

/**
 * One asset's history: what people changed, when a scan saw it, and when it went quiet.
 *
 * The three sources are shown together and labelled, because they carry different weight: a
 * person's change is a decision, a scan is an observation, and an alert is a conclusion drawn
 * from several scans. Reading them as one list is what answers "what has happened to this
 * thing", which is the question somebody asks before they touch it.
 */
export function AssetHistoryCard({ assetId }: { assetId: string }) {
  const history = useApi<History>(assetId ? `/api/v1/assets/${assetId}/history` : null);
  const data = history.data;

  return (
    <Card>
      <CardHead
        title="History"
        sub="What changed, what the scans saw, and when it went quiet. Newest first."
      />
      <ResourceAlerts resource={history} what="the history" />

      {history.busy ? (
        <LoadingState label="Loading the history" rows={3} />
      ) : history.blocked ? null : !data ? null : (
        <>
          <div className="card__body card__body--tight">
            <div className="toolbar">
              <div className="toolbar__end">
                {data.discovery.missingSince ? (
                  <Badge tone="danger" dot>
                    Missing since {when(data.discovery.missingSince)}
                  </Badge>
                ) : data.discovery.neverSeen ? (
                  <Badge tone="muted" dot>
                    No scan has matched this asset yet
                  </Badge>
                ) : (
                  <Badge tone="success" dot>
                    Seen in {data.discovery.scansSeen} scans
                  </Badge>
                )}
                {data.discovery.firstSeenAt ? (
                  <span className="small muted">
                    First seen {when(data.discovery.firstSeenAt)} · last seen{' '}
                    {data.discovery.lastSeenAt ? when(data.discovery.lastSeenAt) : '—'}
                  </span>
                ) : null}
              </div>
            </div>
          </div>

          {data.timeline.length === 0 ? (
            <EmptyState icon={<IconAudit size={18} />} title="Nothing recorded yet">
              Changes to this asset, the scans that saw it and the alerts it raised all appear
              here.
            </EmptyState>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">When</th>
                    <th scope="col">What</th>
                    <th scope="col">Detail</th>
                    <th scope="col">Who</th>
                  </tr>
                </thead>
                <tbody>
                  {data.timeline.map((entry) => (
                    <tr key={entry.id}>
                      <td data-label="When" className="mono muted nowrap" title={entry.at}>
                        {when(entry.at)}
                      </td>
                      <td data-label="What">
                        <Badge
                          tone={
                            entry.open
                              ? 'danger'
                              : entry.source === 'alert'
                                ? 'warning'
                                : entry.source === 'discovery'
                                  ? 'info'
                                  : 'muted'
                          }
                          dot
                        >
                          {SOURCE_LABEL[entry.source]}
                        </Badge>{' '}
                        {entry.title}
                      </td>
                      <td data-label="Detail" className="muted">
                        {entry.detail ?? '—'}
                        {entry.code ? <span className="mono small"> {entry.code}</span> : null}
                      </td>
                      <td data-label="Who" className="muted">
                        {entry.actorEmail ?? (entry.source === 'audit' ? 'unknown' : 'the connector')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="card__foot small muted">
            Times are UTC. A scan is an observation; a change is a decision.
          </div>
        </>
      )}
    </Card>
  );
}
