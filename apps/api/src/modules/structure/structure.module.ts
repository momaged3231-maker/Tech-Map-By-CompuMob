import { Module } from '@nestjs/common';
import { AuthModule } from '../../auth/auth.module';
import { RequestContextFactory } from '../../auth/request-context.factory';
import { TenantContextService } from '../../auth/tenant-context.service';
import { LocationService } from './application/location.service';
import { ProjectService } from './application/project.service';
import { SiteService } from './application/site.service';
import { LocationRepository } from './infrastructure/location.repository';
import { ProjectRepository } from './infrastructure/project.repository';
import { SiteRepository } from './infrastructure/site.repository';
import { LocationsController } from './presentation/locations.controller';
import { ProjectsController } from './presentation/projects.controller';
import { SitesController } from './presentation/sites.controller';

/**
 * Phase 2 slice A: projects, their sites and the location tree (D-20, D-05).
 */
@Module({
  imports: [AuthModule],
  controllers: [ProjectsController, SitesController, LocationsController],
  providers: [
    ProjectService,
    ProjectRepository,
    SiteService,
    SiteRepository,
    LocationService,
    LocationRepository,
    TenantContextService,
    RequestContextFactory,
  ],
})
export class StructureModule {}
