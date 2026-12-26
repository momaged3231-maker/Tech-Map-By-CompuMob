import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { Paged, PageQuery } from '../../../common/pagination';
import { randomUUID, createHash } from 'node:crypto';
import type {
  DocumentDownload,
  DocumentKind,
  DocumentLinkSummary,
  DocumentStoragePolicy,
  DocumentSummary,
} from '@techmap/contracts';
import { AUDIT_PORT, type AuditPort } from '../../../audit/audit.port';
import { assertCan } from '../../../auth/permissions';
import { isForeignKeyViolation, isUniqueViolation } from '../../../common/pg-errors';
import { claimsFor, type RequestContext } from '../../../common/request-context';
import { UnitOfWork } from '../../../database/unit-of-work';
import { DocumentRepository } from '../infrastructure/document.repository';
import { DOCUMENT_STORAGE, type DocumentStoragePort } from './document-storage.port';
import { DOCUMENT_POLICY, documentPolicy, inspectUpload, safeFilename, type DocumentPolicy } from './upload-policy';

const DOWNLOAD_SECONDS = 60;

/**
 * Documents: validated, uploaded and served by the API. The browser never writes
 * to the bucket and never sees a storage credential; a download is a signed URL
 * that lives for a minute, issued only after the permission check.
 */
@Injectable()
export class DocumentService {
  constructor(
    @Inject(UnitOfWork) private readonly unitOfWork: UnitOfWork | null,
    @Inject(AUDIT_PORT) private readonly audit: AuditPort,
    @Inject(DOCUMENT_STORAGE) private readonly storage: DocumentStoragePort,
    private readonly repository: DocumentRepository,
    // A policy is configuration, so it is a value the service takes rather than
    // something it reads from process.env at the moment of an upload: a test can pin
    // the limits it is exercising, and production gets the same defaults as before.
    @Optional() @Inject(DOCUMENT_POLICY) private readonly policy: DocumentPolicy = documentPolicy(),
  ) {}

  private get db(): UnitOfWork {
    if (!this.unitOfWork) throw new ServiceUnavailableException('Database is not configured');
    return this.unitOfWork;
  }

  async list(
    context: RequestContext,
    options: {
      assetId?: string | undefined;
      siteId?: string | undefined;
      includeSuperseded?: boolean | undefined;
      search?: string | null | undefined;
      page: PageQuery;
    },
  ): Promise<Paged<DocumentSummary>> {
    assertCan(context.role, 'document', 'read');
    return this.db.withTenantContext(claimsFor(context), (client) =>
      this.repository.listDocuments(client, context.tenantId, options),
    );
  }

  async upload(
    context: RequestContext,
    input: { title: string; kind: DocumentKind; filename: string; mimeType: string; bytes: Buffer },
  ): Promise<DocumentSummary> {
    assertCan(context.role, 'document', 'create');

    const problem = inspectUpload(
      { filename: input.filename, mimeType: input.mimeType, bytes: input.bytes },
      this.policy,
    );
    if (problem) throw new UnprocessableEntityException({ message: problem.message, code: problem.code });

    const documentId = randomUUID();
    // The path is derived, never supplied: tenant first, then the row id.
    const storagePath = `${context.tenantId}/${documentId}`;
    const checksum = createHash('sha256').update(input.bytes).digest('hex');

    return this.db.withTenantContext(claimsFor(context), async (client) => {
      const created = await this.repository.insertDocument(client, {
        id: documentId,
        tenantId: context.tenantId,
        title: input.title,
        kind: input.kind,
        storagePath,
        originalFilename: safeFilename(input.filename),
        mimeType: input.mimeType,
        byteSize: input.bytes.length,
        checksumSha256: checksum,
        uploadedBy: context.userId,
      });

      // Upload inside the transaction: if storage refuses, the row rolls back and
      // nothing half-created is left behind.
      await this.storage.put({ path: storagePath, contentType: input.mimeType, bytes: input.bytes });

      await this.audit.record(client, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        action: 'document.uploaded',
        targetType: 'document',
        targetId: created.id,
        requestId: context.requestId,
        metadata: {
          title: created.title,
          kind: created.kind,
          mimeType: created.mimeType,
          byteSize: created.byteSize,
          checksumSha256: checksum,
        },
      });
      return created;
    });
  }

  /** The effective limits, so an operator can compare them with the bucket's own. */
  storagePolicy(): DocumentStoragePolicy {
    return {
      bucket: 'asset-documents',
      maxBytes: this.policy.maxBytes,
      allowedMimeTypes: [...this.policy.allowedMimeTypes],
    };
  }

  /**
   * Upload a new version of a document.
   *
   * The new row supersedes the old one instead of overwriting it: the old bytes stay
   * in the bucket, the old row stays queryable, and the chain says which version a
   * reader should use. A version that was already replaced is refused rather than
   * forking the history into two "latest" branches.
   */
  async replace(
    context: RequestContext,
    documentId: string,
    input: { filename: string; mimeType: string; bytes: Buffer; title?: string | undefined; kind?: DocumentKind | undefined },
  ): Promise<DocumentSummary> {
    assertCan(context.role, 'document', 'update');

    const problem = inspectUpload(
      { filename: input.filename, mimeType: input.mimeType, bytes: input.bytes },
      this.policy,
    );
    if (problem) throw new UnprocessableEntityException({ message: problem.message, code: problem.code });

    const newDocumentId = randomUUID();
    const storagePath = `${context.tenantId}/${newDocumentId}`;
    const checksum = createHash('sha256').update(input.bytes).digest('hex');

    return this.db.withTenantContext(claimsFor(context), async (client) => {
      const previous = await this.repository.findDocument(client, context.tenantId, documentId);
      if (!previous || previous.deletedAt) throw new NotFoundException('Document not found');
      if (!previous.isCurrent) {
        throw new ConflictException({
          message: 'A newer version already replaced this one. Replace the current version instead.',
          code: 'DOCUMENT_NOT_CURRENT',
        });
      }

      const created = await this.repository.insertDocument(client, {
        id: newDocumentId,
        tenantId: context.tenantId,
        title: input.title?.trim() ? input.title.trim() : previous.title,
        kind: input.kind ?? previous.kind,
        storagePath,
        originalFilename: safeFilename(input.filename),
        mimeType: input.mimeType,
        byteSize: input.bytes.length,
        checksumSha256: checksum,
        uploadedBy: context.userId,
        version: previous.version + 1,
        supersedesId: previous.id,
      });

      await this.storage.put({ path: storagePath, contentType: input.mimeType, bytes: input.bytes });
      await this.repository.copyLinks(client, context.tenantId, previous.id, created.id, context.userId);

      await this.audit.record(client, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        action: 'document.replaced',
        targetType: 'document',
        targetId: created.id,
        requestId: context.requestId,
        metadata: {
          supersedesId: previous.id,
          version: created.version,
          mimeType: created.mimeType,
          byteSize: created.byteSize,
          checksumSha256: checksum,
        },
      });
      return created;
    });
  }

  /**
   * Delete a document.
   *
   * Nothing is destroyed: the API has no DELETE grant on any table (D-15a), so this
   * hides the row from lists, refuses its download, and records who did it. The
   * stored object and the audit trail stay where they are.
   */
  async remove(context: RequestContext, documentId: string): Promise<void> {
    assertCan(context.role, 'document', 'update');
    await this.db.withTenantContext(claimsFor(context), async (client) => {
      const removed = await this.repository.markDeleted(client, context.tenantId, documentId);
      if (!removed) throw new NotFoundException('Document not found');

      await this.audit.record(client, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        action: 'document.deleted',
        targetType: 'document',
        targetId: documentId,
        requestId: context.requestId,
        metadata: {},
      });
    });
  }

  async download(context: RequestContext, documentId: string): Promise<DocumentDownload> {
    assertCan(context.role, 'document', 'read');
    const document = await this.db.withTenantContext(claimsFor(context), (client) =>
      this.repository.findDocument(client, context.tenantId, documentId),
    );
    if (!document || document.deletedAt) throw new NotFoundException('Document not found');

    const url = await this.storage.signedUrl({ path: document.storagePath, expiresInSeconds: DOWNLOAD_SECONDS });
    return { url, expiresAt: new Date(Date.now() + DOWNLOAD_SECONDS * 1000).toISOString() };
  }

  async link(
    context: RequestContext,
    input: { documentId: string; assetId: string | null; siteId: string | null },
  ): Promise<DocumentLinkSummary> {
    assertCan(context.role, 'document', 'update');
    if ((input.assetId === null) === (input.siteId === null)) {
      throw new BadRequestException({ message: 'Link a document to an asset or to a site, not both', code: 'DOCUMENT_LINK_TARGET_INVALID' });
    }

    return this.db.withTenantContext(claimsFor(context), async (client) => {
      const document = await this.repository.findDocument(client, context.tenantId, input.documentId);
      if (!document) throw new NotFoundException('Document not found');

      let link: DocumentLinkSummary;
      try {
        link = await this.repository.insertLink(client, {
          tenantId: context.tenantId,
          documentId: input.documentId,
          assetId: input.assetId,
          siteId: input.siteId,
          linkedBy: context.userId,
        });
      } catch (error) {
        if (isForeignKeyViolation(error)) throw new NotFoundException('Asset or site not found');
        if (isUniqueViolation(error)) {
          throw new ConflictException({ message: 'That document is already linked there', code: 'DOCUMENT_ALREADY_LINKED' });
        }
        throw error;
      }

      await this.audit.record(client, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        action: 'document.linked',
        targetType: 'document',
        targetId: input.documentId,
        requestId: context.requestId,
        metadata: { assetId: input.assetId, siteId: input.siteId },
      });
      return link;
    });
  }

  async listLinks(
    context: RequestContext,
    documentId: string,
    page: PageQuery,
  ): Promise<Paged<DocumentLinkSummary>> {
    assertCan(context.role, 'document', 'read');
    return this.db.withTenantContext(claimsFor(context), (client) =>
      this.repository.listLinks(client, context.tenantId, documentId, page),
    );
  }
  /**
   * One document, scoped to the caller's tenant and role. A record outside this
   * tenant is a 404 rather than a 403: a 403 would confirm that the record exists
   * somewhere, which is the one thing a tenant boundary must not leak.
   */
  async find(context: RequestContext, documentId: string): Promise<DocumentSummary> {
    assertCan(context.role, 'document', 'read');
    const found = await this.db.withTenantContext(claimsFor(context), (client) =>
      this.repository.findDocument(client, context.tenantId, documentId),
    );
    // A deleted document leaves its own page as well as the lists: the row survives for
    // the audit, but nobody should be handed a live-looking file that was withdrawn.
    if (!found || found.deletedAt) throw new NotFoundException('Document not found');
    return found;
  }

}
