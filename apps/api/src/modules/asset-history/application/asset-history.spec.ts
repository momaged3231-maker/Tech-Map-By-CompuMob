import { buildAssetHistory, describeAction } from './asset-history';

/**
 * The asset's story, over a fixed set of records.
 *
 * The three sources are merged into one order and one set of sentences, and the two things
 * that are easy to get wrong are asserted here: an open outage stays open, and a device the
 * scans have never matched is said to be unseen rather than shown as seen zero times.
 */

const audit = (id: string, action: string, at: string, metadata: Record<string, unknown> = {}) => ({
  id,
  action,
  targetType: 'asset',
  outcome: 'success',
  actorEmail: 'tech@compumob.example',
  metadata,
  createdAt: new Date(at),
});

describe('buildAssetHistory', () => {
  it('reads an action as a sentence and keeps the code', () => {
    expect(describeAction('asset.created', {})).toBe('Documented');
    expect(describeAction('interface_address.created', {})).toBe('Recorded an address');
    expect(describeAction('site.renamed', {})).toBe('Renamed');
  });

  it('merges the audit trail, the scans and the alerts into one order', () => {
    const history = buildAssetHistory({
      audit: [
        audit('a1', 'asset.created', '2026-12-20T09:00:00Z', { name: 'Lobby camera' }),
        audit('a2', 'interface.created', '2026-12-21T09:00:00Z', { name: 'eth0', macAddress: 'aa:bb:cc:00:00:01' }),
      ],
      alerts: [
        {
          id: 'd1',
          kind: 'device_down',
          detectedAt: '2026-12-24T09:00:00Z',
          resolvedAt: '2026-12-25T09:00:00Z',
          detail: { absentRuns: 3 },
        },
      ],
      discovery: [
        {
          firstSeenAt: '2026-12-21T10:00:00Z',
          lastSeenAt: '2026-12-23T10:00:00Z',
          observationCount: 5,
          state: 'linked',
          deviceKey: 'mac:aa:bb:cc:00:00:01',
          vendor: 'Hikvision',
          name: null,
        },
      ],
    });

    expect(history.timeline.map((entry) => entry.title)).toEqual([
      'Stopped answering',
      'Last seen by a scan',
      'First seen by a scan',
      'Added an interface',
      'Documented',
    ]);
    expect(history.timeline.find((entry) => entry.title === 'Added an interface')?.detail).toBe(
      'eth0 · aa:bb:cc:00:00:01',
    );
    expect(history.discovery).toEqual({
      firstSeenAt: '2026-12-21T10:00:00.000Z',
      lastSeenAt: '2026-12-23T10:00:00.000Z',
      missingSince: null,
      scansSeen: 5,
      neverSeen: false,
    });
  });

  it('keeps an outage open while nobody has seen the device again', () => {
    const history = buildAssetHistory({
      audit: [],
      alerts: [
        { id: 'd1', kind: 'device_down', detectedAt: '2026-12-24T09:00:00Z', resolvedAt: null, detail: { absentRuns: 3 } },
      ],
      discovery: [
        {
          firstSeenAt: '2026-12-21T10:00:00Z',
          lastSeenAt: '2026-12-23T10:00:00Z',
          observationCount: 4,
          state: 'linked',
          deviceKey: 'mac:aa:bb:cc:00:00:01',
          vendor: null,
          name: 'Lobby camera',
        },
      ],
    });

    expect(history.discovery.missingSince).toBe('2026-12-24T09:00:00.000Z');
    expect(history.timeline.find((entry) => entry.title === 'Stopped answering')?.open).toBe(true);
  });

  it('says an asset has never been seen when no scan has matched it', () => {
    const history = buildAssetHistory({
      audit: [audit('a1', 'asset.created', '2026-12-20T09:00:00Z', { name: 'New switch' })],
      alerts: [],
      discovery: [],
    });

    expect(history.discovery).toEqual({
      firstSeenAt: null,
      lastSeenAt: null,
      missingSince: null,
      scansSeen: 0,
      neverSeen: true,
    });
    expect(history.timeline).toHaveLength(1);
  });

  it('does not lose an event when two happen in the same second', () => {
    const history = buildAssetHistory({
      audit: [
        audit('a1', 'asset.created', '2026-12-20T09:00:00Z'),
        audit('a2', 'asset.updated', '2026-12-20T09:00:00Z'),
      ],
      alerts: [],
      discovery: [],
    });

    expect(history.timeline.map((entry) => entry.id).sort()).toEqual(['audit:a1', 'audit:a2']);
  });
});
