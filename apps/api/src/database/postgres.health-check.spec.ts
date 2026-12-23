import type { Pool } from 'pg';
import { PostgresHealthCheck } from './postgres.health-check';

const poolThatAnswers = { query: async () => ({ rows: [] }) } as unknown as Pool;
const poolThatRefuses = {
  query: async () => {
    throw new Error('ECONNREFUSED');
  },
} as unknown as Pool;

describe('PostgresHealthCheck (unit)', () => {
  it('reports up when the database answers', async () => {
    await expect(new PostgresHealthCheck(poolThatAnswers).run()).resolves.toEqual({ status: 'up' });
  });

  it('reports down with the driver message instead of throwing', async () => {
    await expect(new PostgresHealthCheck(poolThatRefuses).run()).resolves.toEqual({
      status: 'down',
      detail: 'ECONNREFUSED',
    });
  });

  it('is named postgres so readiness output is readable', () => {
    expect(new PostgresHealthCheck(poolThatAnswers).name).toBe('postgres');
  });
});
