'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import type { AssetSummary, NvrChannelSummary } from '@techmap/contracts';
import { Badge, Card, CardHead, EmptyState, LoadingState, ResourceAlerts } from '@/components/ui';
import { apiFetch } from '@/lib/session-client';
import { readApiError, useApi, usePagedApi } from '@/lib/use-api';

/**
 * The channel map of one NVR.
 *
 * One cell per channel, whether or not a camera is on it: an empty channel is a fact
 * the installer needs to see, so it is a cell that says "Unassigned", not a missing
 * row. The database holds the rule (one camera per channel, one channel per camera);
 * this screen only makes the refusal readable, so a camera already on another channel
 * comes back as a sentence naming that channel.
 */
export function NvrChannelGrid({ nvr, refreshKey = 0 }: { nvr: AssetSummary; refreshKey?: number }) {
  const channels = useApi<NvrChannelSummary[]>(`/api/v1/assets/${nvr.id}/channels`);
  const cameras = usePagedApi<AssetSummary>(`/api/v1/assets?siteId=${nvr.siteId}&category=camera`);
  const [picking, setPicking] = useState<number | null>(null);
  const [busyChannel, setBusyChannel] = useState<number | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const rows = channels.data ?? [];
  const cameraRows = cameras.data ?? [];

  // The count changed above this card, so the channel list has to be read again: a
  // remount alone would show the copy useApi cached a moment ago.
  useEffect(() => {
    if (refreshKey === 0) return;
    channels.reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshKey]);

  async function assign(channelNumber: number, cameraAssetId: string | null) {
    setBusyChannel(channelNumber);
    setError('');
    setMessage('');
    try {
      const response = await apiFetch(`/api/v1/assets/${nvr.id}/channels/${channelNumber}`, {
        method: 'PUT',
        body: JSON.stringify({ cameraAssetId }),
      });
      if (!response.ok) {
        const problem = await readApiError(response);
        setError(problem.message ?? 'Could not change that channel.');
        return;
      }
      setPicking(null);
      setMessage(cameraAssetId ? `Channel ${channelNumber} assigned.` : `Channel ${channelNumber} cleared.`);
      channels.reload();
      cameras.reload();
    } catch {
      setError('The API did not answer. Try again in a moment.');
    } finally {
      setBusyChannel(null);
    }
  }

  return (
    <Card>
      <CardHead
        title="Channels"
        sub="One cell per channel. A camera sits on one channel, and a channel holds one camera."
      />
      <ResourceAlerts resource={channels} what="the channels" />
      {message ? (
        <p className="toast" role="status">
          {message}
        </p>
      ) : null}
      {error ? (
        <p className="alert" role="alert">
          {error}
        </p>
      ) : null}
      {channels.busy ? (
        <LoadingState label="Loading channels" rows={3} />
      ) : rows.length === 0 ? (
        <EmptyState title="This NVR has no channels yet">
          Set the channel count in the details above, and the channels appear here, one per camera input.
        </EmptyState>
      ) : (
        <div className="card__body">
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))',
              gap: 12,
            }}
          >
            {rows.map((channel) => (
              <div
                key={channel.id}
                style={{
                  border: '1px solid var(--border, #d8dde5)',
                  borderRadius: 10,
                  padding: 12,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                  minHeight: 116,
                }}
              >
                <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                  <span className="mono small muted">Channel {channel.channelNumber}</span>
                  {channel.cameraAssetId ? <Badge tone="info">Camera</Badge> : null}
                </div>
                {channel.cameraAssetId ? (
                  <>
                    <Link href={`/assets/${channel.cameraAssetId}`} style={{ fontWeight: 600 }}>
                      {channel.cameraName ?? channel.cameraAssetTag}
                    </Link>
                    <span className="mono small muted">{channel.cameraAssetTag}</span>
                    <button
                      type="button"
                      className="btn btn--sm btn--ghost"
                      onClick={() => void assign(channel.channelNumber, null)}
                      disabled={busyChannel === channel.channelNumber}
                    >
                      {busyChannel === channel.channelNumber ? 'Clearing…' : 'Clear channel'}
                    </button>
                  </>
                ) : (
                  <>
                    <span className="muted small">Unassigned</span>
                    {picking === channel.channelNumber ? (
                      <select
                        className="select"
                        defaultValue=""
                        onChange={(event) => {
                          if (event.target.value) void assign(channel.channelNumber, event.target.value);
                        }}
                      >
                        <option value="">Choose a camera…</option>
                        {cameraRows.map((camera) => (
                          <option key={camera.id} value={camera.id}>
                            {camera.name} ({camera.assetTag})
                          </option>
                        ))}
                      </select>
                    ) : (
                      <button
                        type="button"
                        className="btn btn--sm"
                        onClick={() => setPicking(channel.channelNumber)}
                        disabled={cameraRows.length === 0}
                      >
                        {cameraRows.length === 0 ? 'No cameras on this site' : 'Assign camera'}
                      </button>
                    )}
                  </>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </Card>
  );
}
