import { Module } from '@nestjs/common';
import { AuthModule } from '../../auth/auth.module';
import { RequestContextFactory } from '../../auth/request-context.factory';
import { TenantContextService } from '../../auth/tenant-context.service';
import { SearchService } from './application/search.service';
import { SearchRepository } from './infrastructure/search.repository';
import { SearchController } from './presentation/search.controller';

@Module({
  imports: [AuthModule],
  controllers: [SearchController],
  providers: [SearchService, SearchRepository, TenantContextService, RequestContextFactory],
})
export class SearchModule {}
