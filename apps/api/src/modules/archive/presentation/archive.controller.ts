import { BadRequestException, Controller, HttpCode, Param, ParseUUIDPipe, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { ArchiveResult } from '@techmap/contracts';
import { AuthGuard, type AuthenticatedRequest } from '../../../auth/auth.guard';
import { RequestContextFactory } from '../../../auth/request-context.factory';
import { type RequestContext } from '../../../common/request-context';
import { ArchiveService } from '../application/archive.service';
import { isArchivable } from '../infrastructure/archive.repository';

@ApiTags('archive')
@ApiBearerAuth()
@Controller({ path: 'archive', version: '1' })
@UseGuards(AuthGuard)
export class ArchiveController {
  constructor(
    private readonly archive: ArchiveService,
    private readonly contextFactory: RequestContextFactory,
  ) {}

  private context(request: AuthenticatedRequest): Promise<RequestContext> {
    return this.contextFactory.fromRequest(request);
  }

  @Post(':resource/:id')
  @HttpCode(200)
  @ApiOperation({ summary: 'Archive a record; it disappears from lists and stays auditable' })
  async archiveRecord(
    @Req() request: AuthenticatedRequest,
    @Param('resource') resource: string,
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<{ data: ArchiveResult }> {
    if (!isArchivable(resource)) throw new BadRequestException('Unknown resource');
    const context = await this.context(request);
    return { data: await this.archive.setArchived(context, resource, id, true) };
  }

  @Post(':resource/:id/restore')
  @HttpCode(200)
  @ApiOperation({ summary: 'Restore an archived record' })
  async restore(
    @Req() request: AuthenticatedRequest,
    @Param('resource') resource: string,
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<{ data: ArchiveResult }> {
    if (!isArchivable(resource)) throw new BadRequestException('Unknown resource');
    const context = await this.context(request);
    return { data: await this.archive.setArchived(context, resource, id, false) };
  }
}
