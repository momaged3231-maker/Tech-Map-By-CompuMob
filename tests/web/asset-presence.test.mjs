/**
 * What an asset list says about the connector's view of a device, in words.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { presenceLabel, presenceTone } from '../../apps/web/lib/asset-presence.ts';

const now = new Date('2026-12-31T02:00:00.000Z').getTime();

test('a device no scan has reported says so plainly, with no invented state', () => {
  const scan = { presence: 'never', lastSeenAt: null };
  assert.equal(presenceLabel(scan, now), 'Never seen by the connector');
  assert.equal(presenceTone(scan), 'muted');
});

test('a device in the newest run is online with how long ago it was seen', () => {
  const scan = { presence: 'online', lastSeenAt: '2026-12-31T01:45:00.000Z' };
  assert.equal(presenceLabel(scan, now), 'Online · seen 15 min ago');
  assert.equal(presenceTone(scan), 'success');
});

test('a device the newest run missed is offline, with when it was last seen', () => {
  const scan = { presence: 'offline', lastSeenAt: '2026-12-28T02:00:00.000Z' };
  assert.equal(presenceLabel(scan, now), 'Offline · last seen 3 days ago');
  assert.equal(presenceTone(scan), 'warning');
});

test('the wording stays readable across minutes, hours and days', () => {
  assert.equal(presenceLabel({ presence: 'online', lastSeenAt: '2026-12-31T01:59:40.000Z' }, now), 'Online · seen just now');
  assert.equal(presenceLabel({ presence: 'offline', lastSeenAt: '2026-12-30T23:00:00.000Z' }, now), 'Offline · last seen 3 h ago');
  assert.equal(presenceLabel({ presence: 'offline', lastSeenAt: '2026-12-30T01:00:00.000Z' }, now), 'Offline · last seen yesterday');
});
