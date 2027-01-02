import { BadRequestException, Controller, Get, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { DiagramEdgeSummary } from '@techmap/contracts';
import { AuthGuard, type AuthenticatedRequest } from '../../../auth/auth.guard';
import { RequestContextFactory } from '../../../auth/request-context.factory';
import { parsePageQuery, searchTerm, type Paged } from '../../../common/pagination';
import { ListEdgesQueryDto } from '../../../common/list-queries.dto';
import { type RequestContext } from '../../../common/request-context';
import { DiagramService } from '../application/diagram.service';
import { EDGE_SORTS } from '../infrastructure/diagram.repository';

/**
 * The lines of a diagram, read from the connections somebody recorded.
 *
 * There is no POST here any more. A line used to be drawn in the diagram as its own record
 * (a row in `diagram_edges`), which meant the drawing and the Connections screen could each
 * hold a different answer to "what is plugged into what". The line is now the connection:
 * record the cable on the site, place both devices on the diagram, and the line is there.
 */
@ApiTags('diagrams')
@ApiBearerAuth()
@Controller({ path: 'diagram-edges', version: '1' })
@UseGuards(AuthGuard)
export class EdgesController {
  constructor(
    private readonly diagrams: DiagramService,
    private readonly contextFactory: RequestContextFactory,
  ) {}

  private context(request: AuthenticatedRequest): Promise<RequestContext> {
    return this.contextFactory.fromRequest(request);
  }

  @Get()
  @ApiOperation({ summary: 'List the connections placed on a diagram' })
  async list(
    @Req() request: AuthenticatedRequest,
    @Query() query: ListEdgesQueryDto,
  ): Promise<Paged<DiagramEdgeSummary>> {
    if (!query.diagramId) throw new BadRequestException('diagramId is required');
    const context = await this.context(request);
    return this.diagrams.listEdges(context, {
      diagramId: query.diagramId,
      search: searchTerm(query.q),
      page: parsePageQuery(query, EDGE_SORTS),
    });
  }
}
