import { Module } from '@nestjs/common';
import { AuditModule } from '../../audit/audit.module';
import { AuthModule } from '../../auth/auth.module';
import { RequestContextFactory } from '../../auth/request-context.factory';
import { TenantContextService } from '../../auth/tenant-context.service';
import { loadApiEnv } from '../../config/env';
import { CredentialRepository } from './credential.repository';
import { CREDENTIAL_KEYRING, CREDENTIAL_KEY_VERSION, CredentialService } from './credential.service';
import { parseKeyring, type CredentialKeyring } from './credential-crypto';
import { StepUpService } from './step-up';
import { AssetCredentialsController, CredentialsController } from './presentation/credentials.controller';

/**
 * Stored device credentials.
 *
 * The keyring is read from the environment once, at start-up, and lives only in this
 * process. An empty keyring is not an error: the endpoints answer 503 with
 * CREDENTIALS_NOT_CONFIGURED, so a deployment without the key simply does not offer
 * the feature rather than storing secrets in clear.
 */
@Module({
  imports: [AuthModule, AuditModule],
  controllers: [AssetCredentialsController, CredentialsController],
  providers: [
    CredentialService,
    CredentialRepository,
    StepUpService,
    TenantContextService,
    RequestContextFactory,
    {
      provide: CREDENTIAL_KEYRING,
      useFactory: (): CredentialKeyring => parseKeyring(loadApiEnv().TECHMAP_CREDENTIAL_KEYS),
    },
    {
      provide: CREDENTIAL_KEY_VERSION,
      useFactory: (): number => loadApiEnv().TECHMAP_CREDENTIAL_KEY_VERSION,
    },
  ],
})
export class CredentialsModule {}
