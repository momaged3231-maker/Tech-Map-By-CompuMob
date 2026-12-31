import type { AssetScanState } from '@techmap/contracts';

/** The two facts a list row carries about the connector's last scan of the device. */
export interface ScanFacts {
  /** The latest time the connector reported the device, or null when it never has. */
  lastSeenAt: Date | null;
  /** Whether the device appeared in the most recent finished run for its site. */
  seenInLatestRun: boolean | null;
}

/**
 * Turn the two columns into what the screen says.
 *
 * A device the connector has never reported is `never` with no timestamp, and the list says that
 * in words: a documented device is not evidence that anything is running, and showing a state for
 * it would be inventing one. A device it has reported but not in the latest run is `offline` with
 * the time it was last seen, which is what an operator needs to judge how stale the picture is.
 */
export function toScanState(facts: ScanFacts): AssetScanState {
  const lastSeenAt = facts.lastSeenAt;
  if (!lastSeenAt) return { presence: 'never', lastSeenAt: null };
  return {
    presence: facts.seenInLatestRun === true ? 'online' : 'offline',
    lastSeenAt: lastSeenAt.toISOString(),
  };
}
