import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthGuard, type AuthenticatedRequest } from '../../../auth/auth.guard';
import { RequestContextFactory } from '../../../auth/request-context.factory';
import type { RequestContext } from '../../../common/request-context';
import {
  CredentialService,
  type CredentialView,
  type RevealedCredential,
} from '../credential.service';
import { StepUpService } from '../step-up';
import { CredentialInputDto } from './dto';

@ApiTags('credentials')
@ApiBearerAuth()
@Controller({ path: 'assets', version: '1' })
@UseGuards(AuthGuard)
export class AssetCredentialsController {
  constructor(
    private readonly credentials: CredentialService,
    private readonly contextFactory: RequestContextFactory,
  ) {}

  private context(request: AuthenticatedRequest): Promise<RequestContext> {
    return this.contextFactory.fromRequest(request);
  }

  @Get(':assetId/credentials')
  @ApiOperation({ summary: 'The logins stored for this asset: labels and usernames, never secrets' })
  async list(
    @Req() request: AuthenticatedRequest,
    @Param('assetId', new ParseUUIDPipe()) assetId: string,
  ): Promise<{ data: CredentialView[] }> {
    const context = await this.context(request);
    return { data: await this.credentials.list(context, assetId) };
  }

  @Post(':assetId/credentials')
  @HttpCode(201)
  @ApiOperation({ summary: 'Store a login for this asset, encrypted with the server key' })
  async create(
    @Req() request: AuthenticatedRequest,
    @Param('assetId', new ParseUUIDPipe()) assetId: string,
    @Body() body: CredentialInputDto,
  ): Promise<{ data: CredentialView }> {
    const context = await this.context(request);
    return { data: await this.credentials.create(context, assetId, body) };
  }
}

@ApiTags('credentials')
@ApiBearerAuth()
@Controller({ path: 'credentials', version: '1' })
@UseGuards(AuthGuard)
export class CredentialsController {
  constructor(
    private readonly credentials: CredentialService,
    private readonly stepUp: StepUpService,
    private readonly contextFactory: RequestContextFactory,
  ) {}

  private context(request: AuthenticatedRequest): Promise<RequestContext> {
    return this.contextFactory.fromRequest(request);
  }

  @Put(':credentialId')
  @ApiOperation({ summary: 'Replace a stored login; the old ciphertext is overwritten' })
  async update(
    @Req() request: AuthenticatedRequest,
    @Param('credentialId', new ParseUUIDPipe()) credentialId: string,
    @Body() body: CredentialInputDto,
  ): Promise<{ data: CredentialView }> {
    const context = await this.context(request);
    return { data: await this.credentials.update(context, credentialId, body) };
  }

  @Delete(':credentialId')
  @HttpCode(204)
  @ApiOperation({ summary: 'Remove a stored login for good: the row and its ciphertext' })
  async remove(
    @Req() request: AuthenticatedRequest,
    @Param('credentialId', new ParseUUIDPipe()) credentialId: string,
  ): Promise<void> {
    const context = await this.context(request);
    await this.credentials.remove(context, credentialId);
  }

  /**
   * The only endpoint that returns a secret.
   *
   * It requires a second access token in `x-techmap-step-up`, minted after the person
   * re-entered their password or completed MFA in the last five minutes. A session
   * that was merely open is not enough, and the refusal is audited.
   */
  @Post(':credentialId/reveal')
  @HttpCode(200)
  @ApiOperation({ summary: 'Reveal a stored password once; needs a fresh re-authentication' })
  async reveal(
    @Req() request: AuthenticatedRequest,
    @Param('credentialId', new ParseUUIDPipe()) credentialId: string,
  ): Promise<{ data: RevealedCredential }> {
    const context = await this.context(request);
    const stepUp = await this.stepUp.check(request);
    return { data: await this.credentials.reveal(context, credentialId, stepUp) };
  }
}
