/**
 * One asset's story, assembled from three records that never knew about each other.
 *
 * The audit trail knows what a person changed and who did it. The scan candidates know when
 * the device was first and last seen. The alerts know when it stopped answering and when it
 * came back. Read separately they answer three different questions; read together, in time
 * order, they answer "what has happened to this switch since we documented it", which is the
 * question somebody asks before they touch it.
 *
 * Pure on purpose: the sentences and the ordering are asserted in tests rather than eyeballed
 * on a screen.
 */

export type HistorySource = 'audit' | 'alert' | 'discovery';

export interface HistoryEntry {
  id: string;
  at: string;
  source: HistorySource;
  /** A sentence a person reads, not an action code. */
  title: string;
  /** The action code, kept so the row can be traced back to the audit trail. */
  code: string | null;
  /** What changed, in the record's own words: a name, an address, a label. */
  detail: string | null;
  actorEmail: string | null;
  /** True when this is the thing that is wrong right now, such as an open outage. */
  open: boolean;
}

export interface DiscoverySummary {
  /** The earliest first_seen_at across the candidates linked to this asset. */
  firstSeenAt: string | null;
  lastSeenAt: string | null;
  /** Set while an outage for this asset is still open. */
  missingSince: string | null;
  /** How many scans have seen it, across every linked candidate. */
  scansSeen: number;
  /** Set when the asset is documented but no scan has ever matched it. */
  neverSeen: boolean;
}

export interface AssetHistory {
  discovery: DiscoverySummary;
  timeline: HistoryEntry[];
}

export interface HistoryInput {
  audit: {
    id: string;
    action: string;
    targetType: string;
    outcome: string;
    actorEmail: string | null;
    metadata: Record<string, unknown>;
    createdAt: Date | string;
  }[];
  alerts: {
    id: string;
    kind: string;
    detectedAt: Date | string;
    resolvedAt: Date | string | null;
    detail: Record<string, unknown>;
  }[];
  discovery: {
    firstSeenAt: Date | string;
    lastSeenAt: Date | string;
    observationCount: number;
    state: string;
    deviceKey: string;
    vendor: string | null;
    name: string | null;
  }[];
}

const iso = (value: Date | string): string =>
  typeof value === 'string' ? new Date(value).toISOString() : value.toISOString();

/**
 * The audit action as a sentence.
 *
 * The action code stays on the row, so a person can find the same event in the audit trail;
 * what they read first is what happened.
 */
export function describeAction(action: string, metadata: Record<string, unknown>): string {
  const known: Record<string, string> = {
    'asset.created': 'Documented',
    'asset.updated': 'Changed the record',
    'asset.archived': 'Archived',
    'asset.restored': 'Restored',
    'asset.imported': 'Imported from a spreadsheet',
    'interface.created': 'Added an interface',
    'interface.updated': 'Changed an interface',
    'interface_address.created': 'Recorded an address',
    'interface_address.updated': 'Changed an address',
    'asset_credential.created': 'Stored a login',
    'asset_credential.updated': 'Replaced a stored login',
    'asset_credential.deleted': 'Removed a stored login',
    'asset_credential.revealed': 'Revealed a stored password',
    'asset_credential.reveal_refused': 'A password reveal was refused',
    'nvr_channel.updated': 'Changed a camera channel',
  };
  if (known[action]) return known[action];
  // An action this list has not met yet still reads as words rather than as a token.
  const [, verb = action] = action.split('.');
  return verb.replace(/_/g, ' ').replace(/^./, (letter) => letter.toUpperCase());
}

function describeDetail(action: string, metadata: Record<string, unknown>): string | null {
  const text = (key: string): string | null => {
    const value = metadata[key];
    return typeof value === 'string' && value.trim() !== '' ? value : null;
  };

  if (action.startsWith('interface_address.')) {
    const address = text('address');
    return address ? `Address ${address}` : null;
  }
  if (action.startsWith('interface.')) {
    const name = text('name');
    const mac = text('macAddress');
    return [name, mac].filter(Boolean).join(' · ') || null;
  }
  if (action.startsWith('asset_credential.')) {
    const label = text('label');
    return label ? `Login "${label}"` : null;
  }
  const name = text('name');
  if (name) return name;
  const status = text('status');
  if (status) return `Status ${status}`;
  return null;
}

export function buildAssetHistory(input: HistoryInput): AssetHistory {
  const timeline: HistoryEntry[] = [];

  for (const row of input.audit) {
    timeline.push({
      id: `audit:${row.id}`,
      at: iso(row.createdAt),
      source: 'audit',
      title: describeAction(row.action, row.metadata),
      code: row.action,
      detail: describeDetail(row.action, row.metadata),
      actorEmail: row.actorEmail,
      open: row.outcome === 'failure',
    });
  }

  for (const row of input.alerts) {
    const down = row.kind === 'device_down';
    timeline.push({
      id: `alert:${row.id}`,
      at: iso(row.detectedAt),
      source: 'alert',
      title: down ? 'Stopped answering' : 'Answered again',
      code: row.kind,
      detail: down
        ? typeof row.detail.absentRuns === 'number'
          ? `Missing from ${row.detail.absentRuns} scans in a row`
          : null
        : null,
      actorEmail: null,
      // An outage that nobody has closed is the one thing on this page that is still true.
      open: down && row.resolvedAt === null,
    });
  }

  const firstSeen = input.discovery.reduce<string | null>((earliest, row) => {
    const at = iso(row.firstSeenAt);
    return earliest === null || at < earliest ? at : earliest;
  }, null);
  const lastSeen = input.discovery.reduce<string | null>((latest, row) => {
    const at = iso(row.lastSeenAt);
    return latest === null || at > latest ? at : latest;
  }, null);

  if (firstSeen && lastSeen) {
    timeline.push({
      id: 'discovery:first-seen',
      at: firstSeen,
      source: 'discovery',
      title: 'First seen by a scan',
      code: null,
      detail: input.discovery
        .map((row) => row.name ?? row.vendor ?? row.deviceKey)
        .filter(Boolean)
        .join(', '),
      actorEmail: null,
      open: false,
    });
    timeline.push({
      id: 'discovery:last-seen',
      at: lastSeen,
      source: 'discovery',
      title: 'Last seen by a scan',
      code: null,
      detail: null,
      actorEmail: null,
      open: false,
    });
  }

  // Newest first. The order is the point of the page, so it is sorted here rather than left
  // to three separate queries agreeing with each other.
  timeline.sort((left, right) => (left.at < right.at ? 1 : left.at > right.at ? -1 : 0));

  const openOutage = input.alerts.find((row) => row.kind === 'device_down' && row.resolvedAt === null);

  return {
    discovery: {
      firstSeenAt: firstSeen,
      lastSeenAt: lastSeen,
      missingSince: openOutage ? iso(openOutage.detectedAt) : null,
      scansSeen: input.discovery.reduce((total, row) => total + row.observationCount, 0),
      neverSeen: input.discovery.length === 0,
    },
    timeline,
  };
}
