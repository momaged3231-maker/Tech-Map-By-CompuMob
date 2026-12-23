import { Module } from '@nestjs/common';
import { AuthModule } from '../../auth/auth.module';
import { RequestContextFactory } from '../../auth/request-context.factory';
import { TenantContextService } from '../../auth/tenant-context.service';
import { ArchiveService } from './application/archive.service';
import { ArchiveRepository } from './infrastructure/archive.repository';
import { ArchiveController } from './presentation/archive.controller';

/** Phase 2 slice E: archive and restore (D-09). */
@Module({
  imports: [AuthModule],
  controllers: [ArchiveController],
  providers: [ArchiveService, ArchiveRepository, TenantContextService, RequestContextFactory],
})
export class ArchiveModule {}
