import { toScanState } from './asset-presence';

describe('toScanState', () => {
  it('says the connector never saw a device it never reported', () => {
    expect(toScanState({ lastSeenAt: null, seenInLatestRun: null })).toEqual({
      presence: 'never',
      lastSeenAt: null,
    });
  });

  it('says online when the device was in the most recent finished run', () => {
    const seen = new Date('2026-12-31T00:20:00.000Z');
    expect(toScanState({ lastSeenAt: seen, seenInLatestRun: true })).toEqual({
      presence: 'online',
      lastSeenAt: '2026-12-31T00:20:00.000Z',
    });
  });

  it('says offline with the time it was last seen when the latest run missed it', () => {
    const seen = new Date('2026-12-30T21:05:00.000Z');
    expect(toScanState({ lastSeenAt: seen, seenInLatestRun: false })).toEqual({
      presence: 'offline',
      lastSeenAt: '2026-12-30T21:05:00.000Z',
    });
  });

  it('treats a device seen before any run has finished as offline, not online', () => {
    const seen = new Date('2026-12-30T21:05:00.000Z');
    expect(toScanState({ lastSeenAt: seen, seenInLatestRun: null }).presence).toBe('offline');
  });
});
