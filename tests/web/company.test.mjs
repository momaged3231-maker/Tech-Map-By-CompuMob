/**
 * The company name rule, tested where a person meets it.
 *
 * What this proves: an empty name and an over-long one are refused before the round
 * trip, and an ordinary name passes. What it does not prove: uniqueness of the
 * company address, which only the database can decide.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COMPANY_NAME_MAX, companyNameProblem } from '../../apps/web/lib/company.ts';

test('a real company name passes', () => {
  assert.equal(companyNameProblem('Mirage Bay Resort'), null);
  assert.equal(companyNameProblem('شركة كمبيوموب'), null);
});

test('surrounding spaces do not make a name unusable', () => {
  assert.equal(companyNameProblem('  Compu Mob  '), null);
});

test('an empty name is refused with a sentence, not a code', () => {
  assert.equal(companyNameProblem(''), 'Type your company name.');
  assert.equal(companyNameProblem('   '), 'Type your company name.');
});

test('a name longer than the column is refused before the round trip', () => {
  assert.equal(
    companyNameProblem('x'.repeat(COMPANY_NAME_MAX + 1)),
    `Keep it to ${COMPANY_NAME_MAX} characters or fewer.`,
  );
  assert.equal(companyNameProblem('x'.repeat(COMPANY_NAME_MAX)), null);
});
