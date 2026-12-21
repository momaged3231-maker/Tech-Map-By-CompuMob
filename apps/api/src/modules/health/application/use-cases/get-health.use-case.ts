import { Inject, Injectable } from '@nestjs/common';
import { HEALTH_PROBER, type HealthProberPort } from '../ports/health-prober.port';
import type { HealthStatus } from '../../domain/health';

/**
 * Application use-case. Depends on domain + ports only.
 * Batch 1 note: health is a read probe — no business mutation, hence no Audit Port
 * invocation is required here. All future business mutations MUST go through the
 * Audit Port in the same DB transaction (architecture §8.1); none exist in Batch 1.
 */
@Injectable()
export class GetHealthUseCase {
  constructor(@Inject(HEALTH_PROBER) private readonly prober: HealthProberPort) {}

  async execute(): Promise<HealthStatus> {
    return this.prober.probe();
  }
}
