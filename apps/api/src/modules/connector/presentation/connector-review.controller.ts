import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { AuthGuard, type AuthenticatedRequest } from '../../../auth/auth.guard';
import { RequestContextFactory } from '../../../auth/request-context.factory';
import type { RequestContext } from '../../../common/request-context';
import { ConnectorService } from '../application/connector.service';
import type { CandidateReview } from '../infrastructure/connector.repository';

class CreateAssetFromCandidateDto {
  @IsString()
  @MaxLength(200)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  assetTag?: string | null;
}

/** Accept a candidate either by naming an asset or by naming a new one. */
class AcceptCandidateDto {
  @IsOptional()
  @IsUUID(undefined, { message: 'assetId must be a UUID.' })
  assetId?: string | null;

  @IsOptional()
  createAsset?: CreateAssetFromCandidateDto | null;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string | null;
}

class IgnoreCandidateDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string | null;
}

/**
 * The review of what a scan found.
 *
 * This is the screen's whole API: what a scan saw that nobody has reviewed, and the three
 * things a person can do about it. Accepting is the only path from a candidate to an asset, it
 * needs asset:update rather than a technician's read, and the service records who decided in
 * the same transaction. Nothing here writes a documented field automatically.
 */
@ApiTags('discovery')
@ApiBearerAuth()
@Controller({ path: 'discovery', version: '1' })
@UseGuards(AuthGuard)
export class ConnectorReviewController {
  constructor(
    private readonly connector: ConnectorService,
    private readonly contextFactory: RequestContextFactory,
  ) {}

  private context(request: AuthenticatedRequest): Promise<RequestContext> {
    return this.contextFactory.fromRequest(request);
  }

  @Get('candidates')
  @ApiOperation({ summary: 'What a scan found on this site that nobody has reviewed' })
  @ApiOkResponse({ description: 'Unreviewed candidates, newest evidence first, with a suggestion' })
  async list(
    @Req() request: AuthenticatedRequest,
    @Query('siteId', new ParseUUIDPipe()) siteId: string,
  ): Promise<{ data: CandidateReview[] }> {
    const context = await this.context(request);
    return { data: await this.connector.listUnreviewedCandidates(context, siteId) };
  }

  @Post('candidates/:candidateId/accept')
  @ApiOperation({ summary: 'Link a candidate to an existing asset, or create an asset from it' })
  async accept(
    @Req() request: AuthenticatedRequest,
    @Param('candidateId', new ParseUUIDPipe()) candidateId: string,
    @Body() body: AcceptCandidateDto,
  ): Promise<{ data: { assetId: string } }> {
    const context = await this.context(request);
    return {
      data: await this.connector.acceptCandidate(context, candidateId, {
        assetId: body.assetId ?? null,
        createAsset: body.createAsset ?? null,
        note: body.note ?? null,
      }),
    };
  }

  @Post('candidates/:candidateId/ignore')
  @ApiOperation({ summary: 'Set a candidate aside without documenting anything' })
  async ignore(
    @Req() request: AuthenticatedRequest,
    @Param('candidateId', new ParseUUIDPipe()) candidateId: string,
    @Body() body: IgnoreCandidateDto,
  ): Promise<{ data: { ignored: true } }> {
    const context = await this.context(request);
    await this.connector.ignoreCandidate(context, candidateId, body.note ?? null);
    return { data: { ignored: true } };
  }
}
