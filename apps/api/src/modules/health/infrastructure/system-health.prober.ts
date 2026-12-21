import { Injectable } from '@nestjs/common';
import { createHealthStatus, type HealthStatus } from '../domain/health';
import type { HealthProberPort } from '../application/ports/health-prober.port';

/** Infrastructure adapter. Contains no authorization logic. */
@Injectable()
export class SystemHealthProber implements HealthProberPort {
  async probe(): Promise<HealthStatus> {
    return createHealthStatus(new Date().toISOString());
  }
}
