import { GetHealthUseCase } from './get-health.use-case';
import { createHealthStatus } from '../../domain/health';
import type { HealthProberPort } from '../ports/health-prober.port';

describe('GetHealthUseCase (unit)', () => {
  it('returns ok status from the prober port', async () => {
    const fixed = createHealthStatus('2026-12-22T00:00:00.000Z');
    const prober: HealthProberPort = {
      probe: async () => fixed,
    };
    const useCase = new GetHealthUseCase(prober);
    await expect(useCase.execute()).resolves.toEqual({
      status: 'ok',
      service: 'techmap-api',
      timestamp: '2026-12-22T00:00:00.000Z',
    });
  });
});
