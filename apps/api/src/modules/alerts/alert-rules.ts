/**
 * The alert rules, with no database in them.
 *
 * Everything here is a pure function of what the scans said, so the two rules that make
 * alerts useful rather than noisy can be tested against exact run sequences instead of
 * against whatever the last live scan happened to look like:
 *
 *   - a device is down only after it was being seen and then missed three scans in a row;
 *   - when most of a site's watched devices vanish in the same scan, that is one alert about
 *     the site, and the forty camera alerts are not raised at all.
 *
 * "Watched" is narrow on purpose: an asset with status `active` that a person has linked to
 * something the scanner saw. A planned asset has never been on the network to miss, a retired
 * one is expected to be gone, and a device nobody linked is not a documented device.
 */

export type AlertKind =
  | 'device_down'
  | 'device_back_up'
  | 'site_lost_contact'
  | 'undocumented_device';

/** A device missing from this many scans in a row is down. */
export const ABSENT_RUNS_FOR_DOWN = 3;

/**
 * ...but only if it was seen in this many scans before it went missing. Without this a device
 * linked to a switch that was never scanned would be "down" on its first quiet scan.
 */
export const PRESENT_RUNS_BEFORE_ABSENCE = 3;

/**
 * The site-level rule: when at least this share of the watched devices that answered last
 * time are missing in the same scan, and the site has enough devices for the pattern to mean
 * something, the site lost contact.
 */
export const SITE_LOST_FRACTION = 0.6;
export const SITE_LOST_MIN_WATCHED = 5;

export interface ScanRun {
  id: string;
  startedAt: string;
}

export interface WatchedDevice {
  assetId: string;
  assetTag: string;
  name: string;
  /** Every candidate key a person has linked to this asset. */
  deviceKeys: string[];
}

export interface ObservedDevice {
  runId: string;
  deviceKey: string;
}

export interface OpenAlert {
  id: string;
  kind: AlertKind;
  assetId: string | null;
  candidateId: string | null;
}

/** Something seen on the newest scan that the documentation does not have. */
export interface NewDevice {
  candidateId: string;
  deviceKey: string;
  vendor: string | null;
  name: string | null;
  address: string | null;
  firstSeenAt: string;
}

export interface AlertDecision {
  kind: AlertKind;
  assetId: string | null;
  candidateId: string | null;
  runId: string | null;
  detectedAt: string;
  detail: Record<string, unknown>;
}

export interface AlertResolution {
  alertId: string;
  at: string;
  detail: Record<string, unknown>;
}

export interface Evaluation {
  open: AlertDecision[];
  resolve: AlertResolution[];
}

export interface EvaluationInput {
  /** Newest first. The engine never looks further back than it needs to. */
  runs: ScanRun[];
  watched: WatchedDevice[];
  observed: ObservedDevice[];
  openAlerts: OpenAlert[];
  /** Candidates seen in the newest run that are neither linked nor ignored. */
  newDevices: NewDevice[];
  /**
   * Candidates whose open alert should close because a person has now dealt with them:
   * linked to an asset, or ignored. Reviewing is the only thing that closes one.
   */
  reviewedCandidateIds: string[];
}

export function evaluateAlerts(input: EvaluationInput): Evaluation {
  const { runs, watched, openAlerts } = input;
  const open: AlertDecision[] = [];
  const resolve: AlertResolution[] = [];

  const newest = runs[0];
  if (!newest) return { open, resolve };

  const seen = new Map<string, Set<string>>();
  for (const observation of input.observed) {
    const keys = seen.get(observation.runId) ?? new Set<string>();
    keys.add(observation.deviceKey);
    seen.set(observation.runId, keys);
  }

  const isSeen = (device: WatchedDevice, run: ScanRun): boolean =>
    device.deviceKeys.some((key) => seen.get(run.id)?.has(key) ?? false);

  const watchedPresentIn = (run: ScanRun): number =>
    watched.filter((device) => isSeen(device, run)).length;

  // ---- the site rule -------------------------------------------------------
  //
  // Decided before the device rule because it decides whether the device rule may speak.
  const previous = runs[1];
  const presentNow = watchedPresentIn(newest);
  const presentBefore = previous ? watchedPresentIn(previous) : 0;
  const missingNow = Math.max(0, presentBefore - presentNow);
  const siteLost =
    previous !== undefined &&
    presentBefore >= SITE_LOST_MIN_WATCHED &&
    missingNow / presentBefore >= SITE_LOST_FRACTION;

  const openSiteAlert = openAlerts.find((alert) => alert.kind === 'site_lost_contact');

  if (siteLost) {
    if (!openSiteAlert) {
      open.push({
        kind: 'site_lost_contact',
        assetId: null,
        candidateId: null,
        runId: newest.id,
        detectedAt: newest.startedAt,
        detail: {
          watchedDevices: watched.length,
          answeredLastScan: presentBefore,
          answeredThisScan: presentNow,
          missingThisScan: missingNow,
          runId: newest.id,
          // Said on the screen, so nobody reads this as forty devices failing at once.
          suppressedDeviceAlerts: missingNow,
        },
      });
    }
  } else if (openSiteAlert && presentNow > 0) {
    resolve.push({
      alertId: openSiteAlert.id,
      at: newest.startedAt,
      detail: { answeredThisScan: presentNow },
    });
  }

  // ---- the device rule -----------------------------------------------------
  for (const device of watched) {
    const openForAsset = openAlerts.find((alert) => alert.assetId === device.assetId);
    const downAlert = openForAsset?.kind === 'device_down' ? openForAsset : null;

    if (isSeen(device, newest)) {
      if (downAlert) {
        resolve.push({
          alertId: downAlert.id,
          at: newest.startedAt,
          detail: { seenAgainInRun: newest.id },
        });
        open.push({
          kind: 'device_back_up',
          assetId: device.assetId,
          candidateId: null,
          runId: newest.id,
          detectedAt: newest.startedAt,
          detail: { assetTag: device.assetTag, name: device.name },
        });
      }
      continue;
    }

    // Absent in the newest scan: how long has it been missing?
    let absentRuns = 0;
    for (const run of runs) {
      if (isSeen(device, run)) break;
      absentRuns += 1;
    }

    const beforeStreak = runs.slice(absentRuns, absentRuns + PRESENT_RUNS_BEFORE_ABSENCE);
    const wasBeingSeen =
      beforeStreak.length === PRESENT_RUNS_BEFORE_ABSENCE && beforeStreak.every((run) => isSeen(device, run));

    if (downAlert || !wasBeingSeen || absentRuns < ABSENT_RUNS_FOR_DOWN) continue;
    // The site rule already said the important thing. Adding one alert per camera on top of
    // it is the noise the site rule exists to prevent.
    if (siteLost) continue;

    const lastSeenRun = runs.find((run) => isSeen(device, run));

    open.push({
      kind: 'device_down',
      assetId: device.assetId,
      candidateId: null,
      runId: newest.id,
      detectedAt: newest.startedAt,
      detail: {
        assetTag: device.assetTag,
        name: device.name,
        absentRuns,
        lastSeenAt: lastSeenRun?.startedAt ?? null,
        lastSeenRunId: lastSeenRun?.id ?? null,
      },
    });
  }

  // ---- undocumented devices ------------------------------------------------
  for (const device of input.newDevices) {
    const alreadyOpen = openAlerts.some(
      (alert) => alert.kind === 'undocumented_device' && alert.candidateId === device.candidateId,
    );
    if (alreadyOpen) continue;
    open.push({
      kind: 'undocumented_device',
      assetId: null,
      candidateId: device.candidateId,
      runId: newest.id,
      detectedAt: newest.startedAt,
      detail: {
        deviceKey: device.deviceKey,
        vendor: device.vendor,
        name: device.name,
        address: device.address,
        firstSeenAt: device.firstSeenAt,
      },
    });
  }

  // A device alert about something nobody has documented stops being news once a person
  // decides what it is: linked it to an asset, or ignored it.
  const reviewed = new Set(input.reviewedCandidateIds);
  for (const alert of openAlerts) {
    if (alert.kind !== 'undocumented_device') continue;
    if (!alert.candidateId || !reviewed.has(alert.candidateId)) continue;
    resolve.push({
      alertId: alert.id,
      at: newest.startedAt,
      detail: { reason: 'reviewed' },
    });
  }

  return { open, resolve };
}
