import { Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { pagedQuery, type Paged, type PageQuery, type SortSpec } from '../../../common/pagination';
import type { DocumentKind, DocumentLinkSummary, DocumentSummary, Provenance } from '@techmap/contracts';

interface LinkRow {
  id: string;
  document_id: string;
  asset_id: string | null;
  site_id: string | null;
  created_at: Date;
}

const toLink = (row: LinkRow): DocumentLinkSummary => ({
  id: row.id,
  documentId: row.document_id,
  assetId: row.asset_id,
  siteId: row.site_id,
  createdAt: row.created_at.toISOString(),
});

interface DocumentRow {
  id: string;
  title: string;
  kind: DocumentKind;
  original_filename: string;
  mime_type: string;
  byte_size: number;
  provenance: Provenance;
  created_at: Date;
  version: number;
  supersedes_id: string | null;
  deleted_at: Date | null;
  is_current: boolean;
}

interface StoredDocumentRow extends DocumentRow {
  storage_bucket: string;
  storage_path: string;
}

/**
 * A version is current when nothing supersedes it. Derived rather than stored: a flag
 * would have to be cleared on the old row and set on the new one in the same
 * transaction, and one missed update would leave two rows claiming to be current.
 */
const CURRENT_EXPR =
  'not exists (select 1 from documents n where n.supersedes_id = d.id and n.tenant_id = d.tenant_id)';

const DOCUMENT_COLUMNS =
  'id, title, kind, original_filename, mime_type, byte_size::int as byte_size, provenance, created_at, version, supersedes_id, deleted_at';

function toDocument(row: DocumentRow): DocumentSummary {
  return {
    id: row.id,
    title: row.title,
    kind: row.kind,
    originalFilename: row.original_filename,
    mimeType: row.mime_type,
    byteSize: row.byte_size,
    provenance: row.provenance,
    createdAt: row.created_at.toISOString(),
    version: row.version,
    supersedesId: row.supersedes_id,
    isCurrent: row.is_current,
    deletedAt: row.deleted_at ? row.deleted_at.toISOString() : null,
  };
}

/** Sort allowlist for document lists. */
export const DOCUMENT_LINK_SORTS: SortSpec = {
  columns: {
    createdAt: { expr: 'created_at', cast: 'timestamptz' },
  },
  default: 'createdAt',
  defaultDirection: 'asc',
};

export const DOCUMENT_SORTS: SortSpec = {
  columns: {
    title: { expr: 'd.title', cast: 'text' },
    createdAt: { expr: 'd.created_at', cast: 'timestamptz' },
  },
  default: 'createdAt',
  defaultDirection: 'desc',
};

@Injectable()
export class DocumentRepository {
  async listDocuments(
    client: PoolClient,
    tenantId: string,
    options: {
      assetId?: string | undefined;
      siteId?: string | undefined;
      includeSuperseded?: boolean | undefined;
      search?: string | null | undefined;
      page: PageQuery;
    },
  ): Promise<Paged<DocumentSummary>> {
    const linked = Boolean(options.assetId || options.siteId);
    return pagedQuery<DocumentRow, DocumentSummary>({
      client,
      select: `d.id, d.title, d.kind, d.original_filename, d.mime_type,
               d.byte_size::int as byte_size, d.provenance, d.created_at,
               d.version, d.supersedes_id, d.deleted_at, ${CURRENT_EXPR} as is_current`,
      from: linked
        ? 'documents d join document_links l on l.document_id = d.id and l.tenant_id = d.tenant_id'
        : 'documents d',
      idExpr: 'd.id',
      where: [
        'd.tenant_id = $1',
        // A deleted document is gone from every list; the row survives for the audit.
        'd.deleted_at is null',
        // History is available on request, but a list shows the current version so a
        // reader is never handed two answers to "the plan".
        '($4::boolean or ' + CURRENT_EXPR + ')',
        ...(linked
          ? [
              `(($2::uuid is not null and l.asset_id = $2::uuid)
                or ($3::uuid is not null and l.site_id = $3::uuid))`,
            ]
          : ['$2::uuid is null', '$3::uuid is null']),
      ],
      values: [tenantId, options.assetId ?? null, options.siteId ?? null, options.includeSuperseded ?? false],
      page: options.page,
      search: { expr: 'd.title', value: options.search ?? null },
      map: toDocument,
      countExpression: 'count(distinct d.id)::int',
    });
  }

  async findDocument(
    client: PoolClient,
    tenantId: string,
    documentId: string,
  ): Promise<(DocumentSummary & { storageBucket: string; storagePath: string }) | null> {
    const { rows } = await client.query<StoredDocumentRow>(
      `select ${DOCUMENT_COLUMNS}, ${CURRENT_EXPR} as is_current, storage_bucket, storage_path
         from documents d where tenant_id = $1 and id = $2`,
      [tenantId, documentId],
    );
    const row = rows[0];
    if (!row) return null;
    return { ...toDocument(row), storageBucket: row.storage_bucket, storagePath: row.storage_path };
  }

  async insertDocument(
    client: PoolClient,
    input: {
      id: string;
      tenantId: string;
      title: string;
      kind: DocumentKind;
      storagePath: string;
      originalFilename: string;
      mimeType: string;
      byteSize: number;
      checksumSha256: string;
      uploadedBy: string;
      version?: number;
      supersedesId?: string | null;
    },
  ): Promise<DocumentSummary> {
    const { rows } = await client.query<DocumentRow>(
      `insert into documents
         (id, tenant_id, title, kind, storage_path, original_filename, mime_type, byte_size, checksum_sha256, uploaded_by, version, supersedes_id)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       returning ${DOCUMENT_COLUMNS}, true as is_current`,
      [
        input.id,
        input.tenantId,
        input.title,
        input.kind,
        input.storagePath,
        input.originalFilename,
        input.mimeType,
        input.byteSize,
        input.checksumSha256,
        input.uploadedBy,
        input.version ?? 1,
        input.supersedesId ?? null,
      ],
    );
    const row = rows[0];
    if (!row) throw new Error('Insert returned no row');
    return toDocument(row);
  }

  async insertLink(
    client: PoolClient,
    input: { tenantId: string; documentId: string; assetId: string | null; siteId: string | null; linkedBy: string },
  ): Promise<DocumentLinkSummary> {
    const { rows } = await client.query<{
      id: string;
      document_id: string;
      asset_id: string | null;
      site_id: string | null;
      created_at: Date;
    }>(
      `insert into document_links (tenant_id, document_id, asset_id, site_id, linked_by)
       values ($1, $2, $3, $4, $5)
       returning id, document_id, asset_id, site_id, created_at`,
      [input.tenantId, input.documentId, input.assetId, input.siteId, input.linkedBy],
    );
    const row = rows[0];
    if (!row) throw new Error('Insert returned no row');
    return {
      id: row.id,
      documentId: row.document_id,
      assetId: row.asset_id,
      siteId: row.site_id,
      createdAt: row.created_at.toISOString(),
    };
  }

  /** Soft delete: the row, its links and its stored object stay, and lists stop showing it. */
  async markDeleted(client: PoolClient, tenantId: string, documentId: string): Promise<boolean> {
    const { rows } = await client.query<{ id: string }>(
      `update documents set deleted_at = now(), updated_at = now()
        where tenant_id = $1 and id = $2 and deleted_at is null
        returning id`,
      [tenantId, documentId],
    );
    return rows.length > 0;
  }

  /**
   * A replaced document stays attached where the old one was: a new version of a
   * site's plan is still that site's plan, and a replacement that silently detached
   * it would be a worse outcome than not replacing at all.
   */
  async copyLinks(
    client: PoolClient,
    tenantId: string,
    fromDocumentId: string,
    toDocumentId: string,
    linkedBy: string,
  ): Promise<void> {
    await client.query(
      `insert into document_links (tenant_id, document_id, asset_id, site_id, linked_by)
       select tenant_id, $3, asset_id, site_id, $4
         from document_links
        where tenant_id = $1 and document_id = $2
       on conflict do nothing`,
      [tenantId, fromDocumentId, toDocumentId, linkedBy],
    );
  }

  async listLinks(
    client: PoolClient,
    tenantId: string,
    documentId: string,
    page: PageQuery,
  ): Promise<Paged<DocumentLinkSummary>> {
    return pagedQuery<LinkRow, DocumentLinkSummary>({
      client,
      select: 'id, document_id, asset_id, site_id, created_at',
      from: 'document_links',
      where: ['tenant_id = $1', 'document_id = $2'],
      values: [tenantId, documentId],
      page,
      map: toLink,
    });
  }
}
