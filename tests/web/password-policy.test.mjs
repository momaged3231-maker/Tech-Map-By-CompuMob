/**
 * The password rule, tested where a person meets it.
 *
 * What this proves: the length floor, the common-password list, the email check and
 * the sequence check all refuse, and an ordinary long password passes. What it does
 * not prove: anything about breach data or entropy, which the rule does not use.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MIN_PASSWORD_LENGTH, passwordProblem } from '../../apps/web/lib/password-policy.ts';

test('refuses a password shorter than the floor', () => {
  assert.match(passwordProblem('short12'), /at least 12/);
  assert.equal(passwordProblem('x'.repeat(MIN_PASSWORD_LENGTH - 1)), `Use at least ${MIN_PASSWORD_LENGTH} characters.`);
});

test('refuses the passwords everybody types', () => {
  assert.ok(passwordProblem('password1234'));
  assert.ok(passwordProblem('TechMap-Demo-2026'));
});

test('refuses the person\'s own email address', () => {
  assert.ok(passwordProblem('maged-is-here-2026', 'maged@example.com'));
  assert.equal(passwordProblem('maged-is-here-2026', 'someone@example.com'), null);
});

test('refuses a simple sequence', () => {
  assert.ok(passwordProblem('012345678901'));
  assert.ok(passwordProblem('aaaaaaaaaaaa'));
  assert.ok(passwordProblem('abcdefghijkl'));
});

test('accepts an ordinary long password', () => {
  assert.equal(passwordProblem('Harbour-Lantern-42'), null);
});
