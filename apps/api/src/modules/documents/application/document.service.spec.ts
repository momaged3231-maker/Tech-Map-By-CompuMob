import { ForbiddenException, NotFoundException, ServiceUnavailableException, UnprocessableEntityException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import type { AuditEvent, AuditPort } from '../../../audit/audit.port';
import type { RequestContext } from '../../../common/request-context';
import { UnitOfWork } from '../../../database/unit-of-work';
import { DocumentRepository } from '../infrastructure/document.repository';
import { DocumentService } from './document.service';
import type { DocumentStoragePort } from './document-storage.port';
import type { DocumentPolicy } from './upload-policy';

const context: RequestContext = {
  userId: 'user-1',
  aal: 'aal2',
  tenantId: 'tenant-1',
  role: 'engineer',
  requestId: 'req-1',
};

const document = {
  id: 'document-1',
  title: 'Site plan',
  kind: 'drawing' as const,
  originalFilename: 'plan.pdf',
  mimeType: 'application/pdf',
  byteSize: 13,
  provenance: 'documented' as const,
  createdAt: '2026-12-23T00:00:00.000Z',
  version: 1,
  supersedesId: null,
  isCurrent: true,
  deletedAt: null,
};

const pdfBytes = Buffer.from('%PDF-1.7 test', 'utf8');

/**
 * The limits these tests are about. Passed in rather than inherited: the service
 * reads DOCUMENT_MAX_BYTES and DOCUMENT_ALLOWED_MIME_TYPES from the environment by
 * default, and a machine with a tighter limit would turn a passing test red for a
 * reason that has nothing to do with the code under test.
 */
const policy: DocumentPolicy = {
  maxBytes: 1024 * 1024,
  allowedMimeTypes: ['application/pdf', 'image/png'],
};

function harness(options: { putThrows?: boolean; policy?: DocumentPolicy } = {}) {
  const client = {} as PoolClient;
  const statements: string[] = [];
  const auditCalls: { event: AuditEvent; client: PoolClient }[] = [];
  const puts: { path: string; contentType: string }[] = [];
  const unitOfWork = {
    withTenantContext: async (_claims: unknown, work: (c: PoolClient) => Promise<unknown>) => {
      statements.push('begin');
      try {
        const result = await work(client);
        statements.push('commit');
        return result;
      } catch (error) {
        statements.push('rollback');
        throw error;
      }
    },
  } as unknown as UnitOfWork;
  const audit: AuditPort = {
    record: async (receivedClient, event) => {
      auditCalls.push({ event, client: receivedClient });
    },
  };
  const storage: DocumentStoragePort = {
    put: async (input) => {
      if (options.putThrows) throw new ServiceUnavailableException('storage down');
      puts.push({ path: input.path, contentType: input.contentType });
    },
    signedUrl: async (input) => `https://storage.test/${input.path}?token=abc`,
  };
  const repository = {
    listDocuments: jest.fn(async () => [document]),
    findDocument: jest.fn(async () => ({ ...document, storageBucket: 'asset-documents', storagePath: 'tenant-1/document-1' })),
    // Echo what was inserted, the way the repository's returning clause does.
    insertDocument: jest.fn(
      async (
        _client: PoolClient,
        input: { version?: number; supersedesId?: string | null; title?: string },
      ) => ({
        ...document,
        version: input.version ?? 1,
        supersedesId: input.supersedesId ?? null,
        title: input.title ?? document.title,
      }),
    ),
    insertLink: jest.fn(async () => ({
      id: 'link-1',
      documentId: 'document-1',
      assetId: 'asset-1',
      siteId: null,
      createdAt: '2026-12-23T00:00:00.000Z',
    })),
    listLinks: jest.fn(async () => []),
    markDeleted: jest.fn(async () => true),
    copyLinks: jest.fn(async () => undefined),
  };
  const service = new DocumentService(
    unitOfWork,
    audit,
    storage,
    repository as unknown as DocumentRepository,
    options.policy ?? policy,
  );
  return { service, statements, auditCalls, puts, client, repository };
}

describe('DocumentService (unit)', () => {
  it('refuses a viewer upload before touching storage or the database', async () => {
    const { service, statements, puts } = harness();
    await expect(
      service.upload(
        { ...context, role: 'viewer' },
        { title: 'Plan', kind: 'drawing', filename: 'plan.pdf', mimeType: 'application/pdf', bytes: pdfBytes },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(statements).toHaveLength(0);
    expect(puts).toHaveLength(0);
  });

  it('refuses a file that fails the upload policy without storing anything', async () => {
    const { service, statements, puts } = harness();
    await expect(
      service.upload(context, {
        title: 'Plan',
        kind: 'drawing',
        filename: 'plan.pdf',
        mimeType: 'application/pdf',
        bytes: Buffer.from('not a pdf'),
      }),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(statements).toHaveLength(0);
    expect(puts).toHaveLength(0);
  });

  it('stores the object under the tenant and the document id, never a caller path', async () => {
    const { service, puts, repository } = harness();
    await service.upload(context, {
      title: 'Plan',
      kind: 'drawing',
      filename: '../../evil.pdf',
      mimeType: 'application/pdf',
      bytes: pdfBytes,
    });
    expect(puts[0]?.path.startsWith('tenant-1/')).toBe(true);
    expect(puts[0]?.path).not.toContain('..');
    const insertCalls = repository.insertDocument.mock.calls as unknown as Array<
      [unknown, { storagePath: string; originalFilename: string }]
    >;
    const [firstInsert] = insertCalls;
    const inserted = firstInsert?.[1] ?? { storagePath: '', originalFilename: '' };
    expect(inserted.storagePath).toBe(puts[0]?.path);
    expect(inserted.originalFilename).toBe('evil.pdf');
  });

  it('rolls the row back and writes no audit event when storage refuses the upload', async () => {
    const { service, statements, auditCalls } = harness({ putThrows: true });
    await expect(
      service.upload(context, {
        title: 'Plan',
        kind: 'drawing',
        filename: 'plan.pdf',
        mimeType: 'application/pdf',
        bytes: pdfBytes,
      }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(statements).toContain('rollback');
    expect(statements).not.toContain('commit');
    expect(auditCalls).toHaveLength(0);
  });

  it('records document.uploaded with the checksum and size', async () => {
    const { service, auditCalls, client } = harness();
    await service.upload(context, {
      title: 'Plan',
      kind: 'drawing',
      filename: 'plan.pdf',
      mimeType: 'application/pdf',
      bytes: pdfBytes,
    });
    expect(auditCalls[0]?.client).toBe(client);
    expect(auditCalls[0]?.event).toMatchObject({
      action: 'document.uploaded',
      targetType: 'document',
      metadata: { mimeType: 'application/pdf', byteSize: pdfBytes.length },
    });
  });

  it('refuses an upload over the policy limit, whatever the machine says', async () => {
    const { service, statements, puts, auditCalls } = harness({
      policy: { maxBytes: 8, allowedMimeTypes: ['application/pdf'] },
    });
    const tooLarge = Buffer.concat([pdfBytes, Buffer.alloc(16)]);
    await expect(
      service.upload(context, {
        title: 'Plan',
        kind: 'drawing',
        filename: 'plan.pdf',
        mimeType: 'application/pdf',
        bytes: tooLarge,
      }),
    ).rejects.toMatchObject({ response: { code: 'DOCUMENT_TOO_LARGE' } });
    expect(statements).toHaveLength(0);
    expect(puts).toHaveLength(0);
    expect(auditCalls).toHaveLength(0);
  });

  it('refuses a type the pinned policy does not allow', async () => {
    const { service, puts } = harness({ policy: { maxBytes: 1024, allowedMimeTypes: ['image/png'] } });
    await expect(
      service.upload(context, {
        title: 'Plan',
        kind: 'drawing',
        filename: 'plan.pdf',
        mimeType: 'application/pdf',
        bytes: pdfBytes,
      }),
    ).rejects.toMatchObject({ response: { code: 'DOCUMENT_TYPE_NOT_ALLOWED' } });
    expect(puts).toHaveLength(0);
  });

  it('replaces a document with a version that supersedes it, and keeps the old row', async () => {
    const { service, repository, auditCalls, puts } = harness();
    const replaced = await service.replace(context, 'document-1', {
      filename: 'plan-v2.pdf',
      mimeType: 'application/pdf',
      bytes: pdfBytes,
    });
    const inserts = repository.insertDocument.mock.calls as unknown as Array<
      [unknown, { version: number; supersedesId: string | null; title: string; storagePath: string }]
    >;
    const inserted = inserts[0]?.[1];
    expect(inserted?.version).toBe(2);
    expect(inserted?.supersedesId).toBe('document-1');
    expect(inserted?.title).toBe('Site plan');
    expect(inserted?.storagePath).not.toBe('tenant-1/document-1');
    expect(puts[0]?.path).toBe(inserted?.storagePath);
    expect(replaced.version).toBe(2);
    expect(auditCalls[0]?.event).toMatchObject({
      action: 'document.replaced',
      metadata: { supersedesId: 'document-1', version: 2 },
    });
    expect(repository.copyLinks).toHaveBeenCalled();
  });

  it('refuses to replace a version that has already been replaced', async () => {
    const { service, repository, statements } = harness();
    repository.findDocument.mockResolvedValueOnce({ ...document, isCurrent: false } as never);
    await expect(
      service.replace(context, 'document-1', {
        filename: 'plan-v3.pdf',
        mimeType: 'application/pdf',
        bytes: pdfBytes,
      }),
    ).rejects.toMatchObject({ response: { code: 'DOCUMENT_NOT_CURRENT' } });
    // The check needs the row, so it runs inside the transaction and rolls back.
    expect(statements).toEqual(['begin', 'rollback']);
  });

  it('deletes by hiding the row, with an audit event and nothing destroyed', async () => {
    const { service, repository, auditCalls, puts, statements } = harness();
    await service.remove(context, 'document-1');
    expect(repository.markDeleted).toHaveBeenCalledWith(expect.anything(), 'tenant-1', 'document-1');
    expect(auditCalls[0]?.event).toMatchObject({ action: 'document.deleted', targetId: 'document-1' });
    expect(puts).toHaveLength(0);
    expect(statements).toContain('commit');
  });

  it('refuses a download of a deleted document', async () => {
    const { service, repository } = harness();
    repository.findDocument.mockResolvedValueOnce({ ...document, deletedAt: '2026-12-24T00:00:00.000Z' } as never);
    await expect(service.download(context, 'document-1')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('signs a download only after the permission check', async () => {
    const { service } = harness();
    const download = await service.download(context, 'document-1');
    expect(download.url).toContain('token=');
    await expect(service.download({ ...context, role: 'nobody' }, 'document-1')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('returns 404 for a document outside the tenant', async () => {
    const { service, repository } = harness();
    repository.findDocument.mockResolvedValueOnce(null as never);
    await expect(service.download(context, 'missing')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('refuses a link with no target or with both targets', async () => {
    const { service } = harness();
    await expect(service.link(context, { documentId: 'document-1', assetId: null, siteId: null })).rejects.toThrow();
    await expect(
      service.link(context, { documentId: 'document-1', assetId: 'asset-1', siteId: 'site-1' }),
    ).rejects.toThrow();
  });

  it('records document.linked', async () => {
    const { service, auditCalls } = harness();
    await service.link(context, { documentId: 'document-1', assetId: 'asset-1', siteId: null });
    expect(auditCalls[0]?.event).toMatchObject({
      action: 'document.linked',
      targetId: 'document-1',
      metadata: { assetId: 'asset-1', siteId: null },
    });
  });
});
