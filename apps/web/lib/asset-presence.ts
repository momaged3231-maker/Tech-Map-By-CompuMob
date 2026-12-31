import type { AssetScanState } from '@techmap/contracts';

/** The badge tone that matches how the connector last saw the device. */
export function presenceTone(scan: AssetScanState): 'success' | 'warning' | 'muted' {
  if (scan.presence === 'online') return 'success';
  if (scan.presence === 'offline') return 'warning';
  return 'muted';
}

function elapsed(iso: string, now: number): string {
  const minutes = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60000));
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return days === 1 ? 'yesterday' : `${days} days ago`;
}

/**
 * What the list says about the connector's view of the device.
 *
 * A device no scan has ever reported says so plainly: a documented device is not a running one,
 * and a state invented for it would read as fact. A device the connector has reported but did not
 * see in the latest run is offline with when it was last seen, so a stale picture is visible as
 * stale rather than as an outage.
 */
export function presenceLabel(scan: AssetScanState, now: number = Date.now()): string {
  if (scan.presence === 'never') return 'Never seen by the connector';
  if (!scan.lastSeenAt) return scan.presence === 'online' ? 'Online' : 'Offline';
  return scan.presence === 'online'
    ? `Online · seen ${elapsed(scan.lastSeenAt, now)}`
    : `Offline · last seen ${elapsed(scan.lastSeenAt, now)}`;
}

/** The exact moment behind the relative wording, for a tooltip. */
export function presenceWhen(scan: AssetScanState): string | undefined {
  return scan.lastSeenAt ? new Date(scan.lastSeenAt).toLocaleString() : undefined;
}
