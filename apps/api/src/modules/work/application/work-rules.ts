/**
 * The rules of the work, with no database in them.
 *
 * Two of them decide whether a write is allowed, and both are the kind of thing that must be
 * a sentence a person reads rather than a status code:
 *
 *   - a fault is closed by a visit, and only by a visit to the same site;
 *   - an alert opens one fault, and pressing the button again is not a second fault.
 *
 * The third turns an alert into the symptom a technician reads, so the fault says what was
 * wrong in the words of the thing that noticed it.
 */

export interface FaultForClosing {
  id: string;
  siteId: string;
  closedAt: string | null;
}

export interface VisitForClosing {
  id: string;
  siteId: string;
  performedOn: string;
}

export type CloseRefusal = 'FAULT_ALREADY_CLOSED' | 'VISIT_OTHER_SITE';

/** Null when the close is allowed; the reason when it is not. */
export function refuseClose(fault: FaultForClosing, visit: VisitForClosing): CloseRefusal | null {
  if (fault.closedAt !== null) return 'FAULT_ALREADY_CLOSED';
  if (visit.siteId !== fault.siteId) return 'VISIT_OTHER_SITE';
  return null;
}

export interface AlertForFault {
  id: string;
  kind: string;
  siteId: string;
  assetId: string | null;
  detectedAt: string;
  detail: Record<string, unknown>;
}

/**
 * The symptom, as the fault should read it.
 *
 * It quotes the alert rather than paraphrasing it: the numbers that made the alert fire (how
 * many scans, how many devices) are exactly what a technician needs, and a rewritten version
 * would lose them.
 */
export function symptomFromAlert(alert: AlertForFault, subject: { assetTag: string | null; assetName: string | null; siteName: string }): string {
  const device = alert.assetId
    ? [subject.assetTag, subject.assetName].filter(Boolean).join(' ') || 'A documented device'
    : null;

  switch (alert.kind) {
    case 'device_down': {
      const absent = typeof alert.detail.absentRuns === 'number' ? alert.detail.absentRuns : null;
      return absent
        ? `${device} stopped answering: missing from ${absent} scans in a row.`
        : `${device} stopped answering.`;
    }
    case 'site_lost_contact': {
      const before = typeof alert.detail.answeredLastScan === 'number' ? alert.detail.answeredLastScan : null;
      const missing = typeof alert.detail.missingThisScan === 'number' ? alert.detail.missingThisScan : null;
      return before !== null && missing !== null
        ? `${subject.siteName} lost contact: ${missing} of the ${before} devices that answered the scan before were missing from this one.`
        : `${subject.siteName} lost contact.`;
    }
    case 'undocumented_device': {
      const address = typeof alert.detail.address === 'string' ? alert.detail.address : null;
      const key = typeof alert.detail.deviceKey === 'string' ? alert.detail.deviceKey : null;
      return address
        ? `Something undocumented was found on the network at ${address}.`
        : `Something undocumented was found on the network${key ? ` (${key})` : ''}.`;
    }
    default:
      return `Alert: ${alert.kind}.`;
  }
}

/** The alerts that can become a fault: the ones about something being wrong. */
export const FAULTABLE_ALERT_KINDS = new Set(['device_down', 'site_lost_contact', 'undocumented_device']);
