import { GetReadinessUseCase } from './get-readiness.use-case';
import type { HealthCheck } from '../ports/health-check.port';

describe('GetReadinessUseCase (unit)', () => {
  it('reports ok with no registered checks, and says so with an empty map', async () => {
    const result = await new GetReadinessUseCase([]).execute();
    expect(result.status).toBe('ok');
    expect(result.service).toBe('techmap-api');
    expect(result.checks).toEqual({});
    expect(result.uptimeSeconds).toBeGreaterThanOrEqual(0);
  });

  it('reports degraded when a registered check is down', async () => {
    const down: HealthCheck = {
      name: 'postgres',
      run: async () => ({ status: 'down', detail: 'connection refused' }),
    };
    const result = await new GetReadinessUseCase([down]).execute();
    expect(result.status).toBe('degraded');
    expect(result.checks.postgres).toEqual({ status: 'down', detail: 'connection refused' });
  });

  it('treats a throwing check as down rather than failing the request', async () => {
    const boom: HealthCheck = {
      name: 'postgres',
      run: async () => {
        throw new Error('boom');
      },
    };
    const result = await new GetReadinessUseCase([boom]).execute();
    expect(result.status).toBe('degraded');
    expect(result.checks.postgres?.status).toBe('down');
    expect(result.checks.postgres?.detail).toBe('boom');
  });
});
