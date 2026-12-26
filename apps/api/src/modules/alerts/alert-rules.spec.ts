import {
  ABSENT_RUNS_FOR_DOWN,
  SITE_LOST_MIN_WATCHED,
  evaluateAlerts,
  type OpenAlert,
  type ScanRun,
  type WatchedDevice,
} from './alert-rules';

/**
 * The rules, against exact scan sequences.
 *
 * The connector cannot produce a real outage on demand, so these tests are the proof that
 * the rule fires when it should and stays quiet when it should: six scans of history, one
 * device that stops answering, and the site-wide case where forty cameras vanish at once.
 */

const run = (n: number): ScanRun => ({
  id: `00000000-0000-0000-0000-00000000000${n}`,
  startedAt: `2026-12-26T0${n}:00:00.000Z`,
});

/** Newest first, the way the engine reads them. */
const runsNewestFirst = (count: number): ScanRun[] =>
  Array.from({ length: count }, (_, index) => run(count - index));

const camera: WatchedDevice = {
  assetId: 'aaaaaaaa-0000-0000-0000-000000000001',
  assetTag: 'TM-000101',
  name: 'Lobby camera',
  deviceKeys: ['mac:aa:bb:cc:00:00:01'],
};

const switchDevice: WatchedDevice = {
  assetId: 'aaaaaaaa-0000-0000-0000-000000000002',
  assetTag: 'TM-000102',
  name: 'Core switch',
  deviceKeys: ['mac:aa:bb:cc:00:00:02'],
};

function observedIn(runs: ScanRun[], device: WatchedDevice) {
  return runs.flatMap((scan) => device.deviceKeys.map((deviceKey) => ({ runId: scan.id, deviceKey })));
}

describe('evaluateAlerts: a device that stops answering', () => {
  it('raises nothing after two missed scans', () => {
    const runs = runsNewestFirst(6);
    // Seen in the four oldest, missing from the two newest.
    const seenRuns = runs.slice(2);
    const evaluation = evaluateAlerts({
      runs,
      watched: [camera],
      observed: observedIn(seenRuns, camera),
      openAlerts: [],
      newDevices: [],
      reviewedCandidateIds: [],
    });

    expect(evaluation.open).toEqual([]);
    expect(evaluation.resolve).toEqual([]);
  });

  it(`raises device_down once it has missed ${ABSENT_RUNS_FOR_DOWN} scans in a row`, () => {
    const runs = runsNewestFirst(6);
    const seenRuns = runs.slice(ABSENT_RUNS_FOR_DOWN);
    const evaluation = evaluateAlerts({
      runs,
      watched: [camera],
      observed: observedIn(seenRuns, camera),
      openAlerts: [],
      newDevices: [],
      reviewedCandidateIds: [],
    });

    expect(evaluation.open).toHaveLength(1);
    const [alert] = evaluation.open;
    expect(alert?.kind).toBe('device_down');
    expect(alert?.assetId).toBe(camera.assetId);
    expect(alert?.detectedAt).toBe(runs[0]?.startedAt);
    expect(alert?.detail).toMatchObject({ assetTag: camera.assetTag, absentRuns: ABSENT_RUNS_FOR_DOWN });
  });

  it('stays quiet for a device that was never seen before it went missing', () => {
    // A link made yesterday: three scans of history, none of them with the device in them.
    const runs = runsNewestFirst(3);
    const evaluation = evaluateAlerts({
      runs,
      watched: [camera],
      observed: [],
      openAlerts: [],
      newDevices: [],
      reviewedCandidateIds: [],
    });

    expect(evaluation.open).toEqual([]);
  });

  it('does not raise a second alert while the first is still open', () => {
    const runs = runsNewestFirst(6);
    const openAlerts: OpenAlert[] = [
      { id: 'alert-1', kind: 'device_down', assetId: camera.assetId, candidateId: null },
    ];
    const evaluation = evaluateAlerts({
      runs,
      watched: [camera],
      observed: observedIn(runs.slice(ABSENT_RUNS_FOR_DOWN), camera),
      openAlerts,
      newDevices: [],
      reviewedCandidateIds: [],
    });

    expect(evaluation.open).toEqual([]);
    expect(evaluation.resolve).toEqual([]);
  });

  it('closes the outage and records the return when the device answers again', () => {
    const runs = runsNewestFirst(6);
    const openAlerts: OpenAlert[] = [
      { id: 'alert-1', kind: 'device_down', assetId: camera.assetId, candidateId: null },
    ];
    // Back in the newest scan only.
    const evaluation = evaluateAlerts({
      runs,
      watched: [camera],
      observed: observedIn([runs[0] as ScanRun], camera),
      openAlerts,
      newDevices: [],
      reviewedCandidateIds: [],
    });

    expect(evaluation.resolve).toEqual([
      expect.objectContaining({ alertId: 'alert-1', at: runs[0]?.startedAt }),
    ]);
    expect(evaluation.open).toHaveLength(1);
    expect(evaluation.open[0]?.kind).toBe('device_back_up');
  });

  it('treats an asset with no linked device as never watched, not as down', () => {
    const runs = runsNewestFirst(6);
    const unlinked: WatchedDevice = { ...camera, assetId: 'aaaaaaaa-0000-0000-0000-000000000009', deviceKeys: [] };
    const evaluation = evaluateAlerts({
      runs,
      watched: [unlinked],
      observed: [],
      openAlerts: [],
      newDevices: [],
      reviewedCandidateIds: [],
    });

    expect(evaluation.open).toEqual([]);
  });
});

describe('evaluateAlerts: the site rule', () => {
  const manyCameras = (count: number): WatchedDevice[] =>
    Array.from({ length: count }, (_, index) => ({
      assetId: `bbbbbbbb-0000-0000-0000-0000000000${String(index).padStart(2, '0')}`,
      assetTag: `TM-0002${String(index).padStart(2, '0')}`,
      name: `Camera ${index + 1}`,
      deviceKeys: [`mac:aa:bb:cc:11:00:${String(index).padStart(2, '0')}`],
    }));

  it('raises one site alert and no device alerts when most devices vanish at once', () => {
    const runs = runsNewestFirst(6);
    const watched = manyCameras(40);
    // Every device answered the five older scans and none answered the newest one.
    const observed = watched.flatMap((device) => observedIn(runs.slice(1), device));

    const evaluation = evaluateAlerts({
      runs,
      watched,
      observed,
      openAlerts: [],
      newDevices: [],
      reviewedCandidateIds: [],
    });

    expect(evaluation.open).toHaveLength(1);
    expect(evaluation.open[0]).toMatchObject({
      kind: 'site_lost_contact',
      assetId: null,
      candidateId: null,
      detail: { answeredLastScan: 40, answeredThisScan: 0, missingThisScan: 40 },
    });
    expect(evaluation.open.filter((alert) => alert.kind === 'device_down')).toEqual([]);
  });

  it('leaves the device alerts alone when only a few devices go missing', () => {
    const runs = runsNewestFirst(6);
    const watched = manyCameras(10);
    // Three of the ten have missed the last three scans after answering the three before:
    // 3 of the 7 that answered the previous scan is 43%, below the site threshold, so these
    // stay three device alerts rather than one site alert.
    const gone = watched.slice(0, 3);
    const stayed = watched.slice(3);
    const observed = [
      ...stayed.flatMap((device) => observedIn(runs, device)),
      ...gone.flatMap((device) => observedIn(runs.slice(3), device)),
    ];

    const evaluation = evaluateAlerts({
      runs,
      watched,
      observed,
      openAlerts: [],
      newDevices: [],
      reviewedCandidateIds: [],
    });

    expect(evaluation.open.map((alert) => alert.kind)).toEqual([
      'device_down',
      'device_down',
      'device_down',
    ]);
  });

  it('does not call it a site outage on a site too small for the pattern to mean anything', () => {
    const runs = runsNewestFirst(6);
    const watched = manyCameras(SITE_LOST_MIN_WATCHED - 1);
    const observed = watched.flatMap((device) => observedIn(runs.slice(1), device));

    const evaluation = evaluateAlerts({
      runs,
      watched,
      observed,
      openAlerts: [],
      newDevices: [],
      reviewedCandidateIds: [],
    });

    expect(evaluation.open.some((alert) => alert.kind === 'site_lost_contact')).toBe(false);
  });

  it('closes the site alert when the site answers again', () => {
    const runs = runsNewestFirst(6);
    const watched = manyCameras(10);
    const openAlerts: OpenAlert[] = [
      { id: 'site-alert', kind: 'site_lost_contact', assetId: null, candidateId: null },
    ];
    // Eight of the ten answer the newest scan: two missing is well under the site threshold,
    // so contact is back and the site alert closes.
    const observed = [
      ...watched.flatMap((device) => observedIn(runs.slice(1), device)),
      ...watched.slice(0, 8).flatMap((device) => observedIn([runs[0] as ScanRun], device)),
    ];

    const evaluation = evaluateAlerts({
      runs,
      watched,
      observed,
      openAlerts,
      newDevices: [],
      reviewedCandidateIds: [],
    });

    expect(evaluation.resolve).toEqual([
      expect.objectContaining({ alertId: 'site-alert', at: runs[0]?.startedAt }),
    ]);
  });
});

describe('evaluateAlerts: something nobody documented', () => {
  const runs = runsNewestFirst(6);
  const newcomer = {
    candidateId: 'cccccccc-0000-0000-0000-000000000001',
    deviceKey: 'mac:aa:bb:cc:22:00:01',
    vendor: null,
    name: null,
    address: '10.20.30.77',
    firstSeenAt: '2026-12-26T06:00:00.000Z',
  };

  it('raises one alert per unknown device, not one per scan', () => {
    const evaluation = evaluateAlerts({
      runs,
      watched: [],
      observed: [],
      openAlerts: [
        { id: 'alert-new', kind: 'undocumented_device', assetId: null, candidateId: newcomer.candidateId },
      ],
      newDevices: [newcomer],
      reviewedCandidateIds: [],
    });

    expect(evaluation.open).toEqual([]);
  });

  it('raises it once with the facts the scan found', () => {
    const evaluation = evaluateAlerts({
      runs,
      watched: [],
      observed: [],
      openAlerts: [],
      newDevices: [newcomer],
      reviewedCandidateIds: [],
    });

    expect(evaluation.open).toHaveLength(1);
    expect(evaluation.open[0]).toMatchObject({
      kind: 'undocumented_device',
      candidateId: newcomer.candidateId,
      detail: { address: '10.20.30.77', deviceKey: 'mac:aa:bb:cc:22:00:01' },
    });
  });

  it('closes it when a person reviews the device', () => {
    const evaluation = evaluateAlerts({
      runs,
      watched: [],
      observed: [],
      openAlerts: [
        { id: 'alert-new', kind: 'undocumented_device', assetId: null, candidateId: newcomer.candidateId },
      ],
      newDevices: [],
      reviewedCandidateIds: [newcomer.candidateId],
    });

    expect(evaluation.resolve).toEqual([
      expect.objectContaining({ alertId: 'alert-new', detail: { reason: 'reviewed' } }),
    ]);
  });
});

describe('evaluateAlerts: nothing to decide', () => {
  it('returns nothing at all before the first scan', () => {
    const evaluation = evaluateAlerts({
      runs: [],
      watched: [switchDevice],
      observed: [],
      openAlerts: [],
      newDevices: [],
      reviewedCandidateIds: [],
    });

    expect(evaluation).toEqual({ open: [], resolve: [] });
  });
});
