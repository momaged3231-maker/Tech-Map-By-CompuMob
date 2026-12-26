import { FAULTABLE_ALERT_KINDS, refuseClose, symptomFromAlert } from './work-rules';

/**
 * The two rules that decide whether a write is allowed, and the sentence a fault carries.
 *
 * A fault closed without a visit would be a status change pretending to be work, and a second
 * fault from one alert would be the same outage worked twice.
 */

const fault = { id: 'f1', siteId: 'site-a', closedAt: null };
const visit = { id: 'v1', siteId: 'site-a', performedOn: '2026-12-26' };

describe('refuseClose', () => {
  it('allows a visit to the same site to close an open fault', () => {
    expect(refuseClose(fault, visit)).toBeNull();
  });

  it('refuses a fault that is already closed', () => {
    expect(refuseClose({ ...fault, closedAt: '2026-12-25T10:00:00.000Z' }, visit)).toBe('FAULT_ALREADY_CLOSED');
  });

  it('refuses a visit to another site', () => {
    expect(refuseClose(fault, { ...visit, siteId: 'site-b' })).toBe('VISIT_OTHER_SITE');
  });
});

describe('symptomFromAlert', () => {
  const subject = { assetTag: 'TM-000001', assetName: 'Lobby camera', siteName: 'Beach Annex' };

  it('quotes the numbers that made a device alert fire', () => {
    const symptom = symptomFromAlert(
      { id: 'a1', kind: 'device_down', siteId: 's', assetId: 'x', detectedAt: '2026-12-26T09:00:00Z', detail: { absentRuns: 3 } },
      subject,
    );
    expect(symptom).toBe('TM-000001 Lobby camera stopped answering: missing from 3 scans in a row.');
  });

  it('says the site lost contact with the numbers behind it', () => {
    const symptom = symptomFromAlert(
      {
        id: 'a2',
        kind: 'site_lost_contact',
        siteId: 's',
        assetId: null,
        detectedAt: '2026-12-26T09:00:00Z',
        detail: { answeredLastScan: 40, missingThisScan: 40 },
      },
      subject,
    );
    expect(symptom).toBe('Beach Annex lost contact: 40 of the 40 devices that answered the scan before were missing from this one.');
  });

  it('names the address of something undocumented', () => {
    const symptom = symptomFromAlert(
      { id: 'a3', kind: 'undocumented_device', siteId: 's', assetId: null, detectedAt: '2026-12-26T09:00:00Z', detail: { address: '10.20.20.77' } },
      subject,
    );
    expect(symptom).toBe('Something undocumented was found on the network at 10.20.20.77.');
  });

  it('treats a device coming back as not something to work on', () => {
    expect(FAULTABLE_ALERT_KINDS.has('device_back_up')).toBe(false);
    expect(FAULTABLE_ALERT_KINDS.has('device_down')).toBe(true);
  });
});
