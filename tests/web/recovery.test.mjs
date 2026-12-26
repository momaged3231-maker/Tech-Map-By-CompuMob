/**
 * Reading the reset link, and the password rule the page and the route share.
 *
 * The fragment is the whole contract with Supabase's mail: get it wrong and a real
 * link looks broken, or a spent one looks fine until the API refuses it.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { MIN_PASSWORD_LENGTH, passwordProblem, readRecoveryFragment } from '../../apps/web/lib/recovery.ts';

test('a recovery fragment yields its two tokens', () => {
  const link = readRecoveryFragment(
    '#access_token=at-123&expires_in=3600&refresh_token=rt-456&token_type=bearer&type=recovery',
  );
  assert.equal(link.ok, true);
  assert.deepEqual(link.session, { accessToken: 'at-123', refreshToken: 'rt-456' });
});

test('a fragment without the leading hash reads the same', () => {
  const link = readRecoveryFragment('access_token=at-123&refresh_token=rt-456&type=recovery');
  assert.equal(link.ok, true);
});

test('a spent link says so, using the error Supabase put in the fragment', () => {
  const link = readRecoveryFragment(
    '#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired',
  );
  assert.equal(link.ok, false);
  assert.match(link.message, /expired|already used/i);
});

test('a link with only one token is refused rather than half-used', () => {
  const link = readRecoveryFragment('#access_token=at-123&type=recovery');
  assert.equal(link.ok, false);
});

test('an empty fragment asks for the email link instead of pretending', () => {
  const link = readRecoveryFragment('');
  assert.equal(link.ok, false);
  assert.match(link.message, /reset email/i);
});

test('a signup confirmation link is not a reset link', () => {
  const link = readRecoveryFragment('#access_token=at-123&refresh_token=rt-456&type=signup');
  assert.equal(link.ok, false);
});

test('a short password is refused with the minimum in the message', () => {
  const complaint = passwordProblem('short');
  assert.equal(typeof complaint, 'string');
  assert.match(String(complaint), new RegExp(String(MIN_PASSWORD_LENGTH)));
});

test('a long enough password is accepted', () => {
  assert.equal(passwordProblem('correct horse battery'), null);
  assert.equal(passwordProblem('x'.repeat(MIN_PASSWORD_LENGTH)), 'That is a simple sequence. Mix in other characters.');
  assert.equal(passwordProblem('Harbour-Lantern-42'.slice(0, MIN_PASSWORD_LENGTH)), null);
});
