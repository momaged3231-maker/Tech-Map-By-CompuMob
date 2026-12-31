/**
 * The remote desktop screen's three rules, tested where a person meets them.
 *
 * What this proves: no button is drawn unless the API says this person may open a session,
 * the time-left sentence tells the truth at the boundaries, and a refusal is explained in a
 * sentence rather than a code. What it does not prove: that the API really refuses a role or
 * another company's machine - that is tested on the API side.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  REMOTE_CONFIG_PATH,
  closedSessionMessage,
  minutesLeft,
  remoteAvailable,
  sessionTimeLabel,
} from '../../apps/web/lib/remote-desktop.ts';

const now = Date.parse('2026-12-31T10:00:00.000Z');
const at = (minutes) => new Date(now + minutes * 60000).toISOString();

test('the button needs all three yeses', () => {
  assert.equal(remoteAvailable({ enabled: true, configured: true, mayOpen: true }), true);
  assert.equal(remoteAvailable({ enabled: false, configured: true, mayOpen: true }), false);
  assert.equal(remoteAvailable({ enabled: true, configured: false, mayOpen: true }), false);
  assert.equal(remoteAvailable({ enabled: true, configured: true, mayOpen: false }), false);
});

test('an answer that never arrived draws no button', () => {
  assert.equal(remoteAvailable(null), false);
  assert.equal(remoteAvailable(undefined), false);
});

test('the config is asked for at the versioned path', () => {
  assert.equal(REMOTE_CONFIG_PATH, '/api/v1/remote-desktop/config');
});

test('time left is whole minutes, and never negative', () => {
  assert.equal(minutesLeft(at(90), now), 90);
  assert.equal(minutesLeft(at(0.4), now), 0);
  assert.equal(minutesLeft(at(-30), now), 0);
});

test('the sentence says minutes, then hours and minutes', () => {
  assert.equal(sessionTimeLabel(at(5), now), '5 minutes left');
  assert.equal(sessionTimeLabel(at(1), now), 'About a minute left');
  assert.equal(sessionTimeLabel(at(60), now), 'An hour left');
  assert.equal(sessionTimeLabel(at(125), now), '2h 5m left');
  assert.equal(sessionTimeLabel(at(0), now), 'This session has reached its time limit');
});

test('a closed session is explained, not coded', () => {
  assert.match(closedSessionMessage('REMOTE_SESSION_CLOSED'), /has ended/);
  assert.match(closedSessionMessage('REMOTE_DESKTOP_DISABLED'), /switched off/);
  assert.match(closedSessionMessage('PERMISSION_DENIED'), /owner or an admin/);
  assert.match(closedSessionMessage(undefined), /could not be opened/);
});
