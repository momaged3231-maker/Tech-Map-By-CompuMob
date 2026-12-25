import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, Req, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  DOCUMENT_MAX_BYTES,
  type DocumentDownload,
  type DocumentLinkSummary,
  type DocumentStoragePolicy,
  type DocumentSummary,
} from '@techmap/contracts';
import { AuthGuard, type AuthenticatedRequest } from '../../../auth/auth.guard';
import { RequestContextFactory } from '../../../auth/request-context.factory';
import { parsePageQuery, searchTerm, type Paged } from '../../../common/pagination';
import { ListDocumentsQueryDto, ListDocumentLinksQueryDto } from '../../../common/list-queries.dto';
import { type RequestContext } from '../../../common/request-context';
import { DocumentService } from '../application/document.service';
import { normaliseMimeType } from '../application/upload-policy';
import { DOCUMENT_LINK_SORTS } from '../infrastructure/document.repository';
import { DOCUMENT_SORTS } from '../infrastructure/document.repository';
import { CreateDocumentLinkDto, ReplaceDocumentDto, UploadDocumentDto } from './dto';

/** The subset of a multipart file this endpoint uses. */
interface UploadedFileLike {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

@ApiTags('documents')
@ApiBearerAuth()
@Controller({ path: 'documents', version: '1' })
@UseGuards(AuthGuard)
export class DocumentsController {
  constructor(
    private readonly documents: DocumentService,
    private readonly contextFactory: RequestContextFactory,
  ) {}

  private context(request: AuthenticatedRequest): Promise<RequestContext> {
    return this.contextFactory.fromRequest(request);
  }

  @Get()
  @ApiOperation({ summary: 'List documents, optionally for one asset or one site' })
  async list(
    @Req() request: AuthenticatedRequest,
    @Query() query: ListDocumentsQueryDto,
  ): Promise<Paged<DocumentSummary>> {
    const context = await this.context(request);
    return this.documents.list(context, {
      assetId: query.assetId,
      siteId: query.siteId,
      includeSuperseded: query.includeSuperseded === 'true',
      search: searchTerm(query.q),
      page: parsePageQuery(query, DOCUMENT_SORTS),
    });
  }

  @Post()
  @HttpCode(201)
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: DOCUMENT_MAX_BYTES } }))
  @ApiOperation({ summary: 'Upload a document; the API validates type and size before storing it' })
  async upload(
    @Req() request: AuthenticatedRequest,
    @Body() body: UploadDocumentDto,
    @UploadedFile() file?: UploadedFileLike,
  ): Promise<{ data: DocumentSummary }> {
    if (!file) throw new BadRequestException({ message: 'A file is required', code: 'DOCUMENT_FILE_REQUIRED' });
    const context = await this.context(request);
    return {
      data: await this.documents.upload(context, {
        title: body.title.trim(),
        kind: body.kind ?? 'other',
        filename: file.originalname,
        mimeType: normaliseMimeType(file.mimetype),
        bytes: file.buffer,
      }),
    };
  }

  @Post(':documentId/versions')
  @HttpCode(201)
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: DOCUMENT_MAX_BYTES } }))
  @ApiOperation({ summary: 'Upload a new version; the old one stays as history' })
  async replace(
    @Req() request: AuthenticatedRequest,
    @Param('documentId', new ParseUUIDPipe()) documentId: string,
    @Body() body: ReplaceDocumentDto,
    @UploadedFile() file?: UploadedFileLike,
  ): Promise<{ data: DocumentSummary }> {
    if (!file) throw new BadRequestException({ message: 'A file is required', code: 'DOCUMENT_FILE_REQUIRED' });
    const context = await this.context(request);
    return {
      data: await this.documents.replace(context, documentId, {
        filename: file.originalname,
        mimeType: normaliseMimeType(file.mimetype),
        bytes: file.buffer,
        title: body.title,
        kind: body.kind,
      }),
    };
  }

  @Delete(':documentId')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a document; it leaves the lists and keeps its audit trail' })
  async remove(
    @Req() request: AuthenticatedRequest,
    @Param('documentId', new ParseUUIDPipe()) documentId: string,
  ): Promise<void> {
    const context = await this.context(request);
    await this.documents.remove(context, documentId);
  }

  @Get('storage-policy')
  @ApiOperation({ summary: 'The upload limits this API enforces' })
  storagePolicy(): { data: DocumentStoragePolicy } {
    return { data: this.documents.storagePolicy() };
  }

  @Get(':documentId/download')
  @ApiOperation({ summary: 'Get a short-lived download URL for a document' })
  async download(
    @Req() request: AuthenticatedRequest,
    @Param('documentId', new ParseUUIDPipe()) documentId: string,
  ): Promise<{ data: DocumentDownload }> {
    const context = await this.context(request);
    return { data: await this.documents.download(context, documentId) };
  }

  @Get(':documentId/links')
  @ApiOperation({ summary: 'List where a document is attached' })
  async listLinks(
    @Req() request: AuthenticatedRequest,
    @Param('documentId', new ParseUUIDPipe()) documentId: string,
    @Query() query: ListDocumentLinksQueryDto,
  ): Promise<Paged<DocumentLinkSummary>> {
    const context = await this.context(request);
    return this.documents.listLinks(context, documentId, parsePageQuery(query, DOCUMENT_LINK_SORTS));
  }

  @Post(':documentId/links')
  @HttpCode(201)
  @ApiOperation({ summary: 'Attach a document to an asset or to a site' })
  async link(
    @Req() request: AuthenticatedRequest,
    @Param('documentId', new ParseUUIDPipe()) documentId: string,
    @Body() body: CreateDocumentLinkDto,
  ): Promise<{ data: DocumentLinkSummary }> {
    const context = await this.context(request);
    return {
      data: await this.documents.link(context, {
        documentId,
        assetId: body.assetId ?? null,
        siteId: body.siteId ?? null,
      }),
    };
  }
  @Get(':documentId')
  @ApiOperation({ summary: 'Read one document in the active tenant' })
  @ApiOkResponse({ description: 'The document, or 404 when it is not in this tenant' })
  async find(
    @Req() request: AuthenticatedRequest,
    @Param('documentId', new ParseUUIDPipe()) documentId: string,
  ): Promise<{ data: DocumentSummary }> {
    const context = await this.context(request);
    return { data: await this.documents.find(context, documentId) };
  }

}
