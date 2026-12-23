import { Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { pagedQuery, type Paged, type PageQuery, type SortSpec } from '../../../common/pagination';
import type { DocumentKind, DocumentLinkSummary, DocumentSummary, Provenance } from '@techmap/contracts';

interface DocumentRow {
  id: string;
  title: string;
  kind: DocumentKind;
  original_filename: string;
  mime_type: string;
  byte_size: number;
  provenance: Provenance;
  created_at: Date;
}

interface StoredDocumentRow extends DocumentRow {
  storage_bucket: string;
  storage_path: string;
}

const DOCUMENT_COLUMNS = 'id, title, kind, original_filename, mime_type, byte_size::int as byte_size, provenance, created_at';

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
  };
}

/** Sort allowlist for document lists. */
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
    options: { assetId?: string | undefined; siteId?: string | undefined; search?: string | null | undefined; page: PageQuery },
  ): Promise<Paged<DocumentSummary>> {
    const linked = Boolean(options.assetId || options.siteId);
    return pagedQuery<DocumentRow, DocumentSummary>({
      client,
      select: `d.id, d.title, d.kind, d.original_filename, d.mime_type,
               d.byte_size::int as byte_size, d.provenance, d.created_at`,
      from: linked
        ? 'documents d join document_links l on l.document_id = d.id and l.tenant_id = d.tenant_id'
        : 'documents d',
      idExpr: 'd.id',
      where: [
        'd.tenant_id = $1',
        ...(linked
          ? [
              `(($2::uuid is not null and l.asset_id = $2::uuid)
                or ($3::uuid is not null and l.site_id = $3::uuid))`,
            ]
          : ['$2::uuid is null', '$3::uuid is null']),
      ],
      values: [tenantId, options.assetId ?? null, options.siteId ?? null],
      page: options.page,
      search: { expr: 'd.title', value: options.search ?? null },
      cursorOf: (row) => ({ key: row.title, id: row.id }),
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
      `select ${DOCUMENT_COLUMNS}, storage_bucket, storage_path
         from documents where tenant_id = $1 and id = $2`,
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
    },
  ): Promise<DocumentSummary> {
    const { rows } = await client.query<DocumentRow>(
      `insert into documents
         (id, tenant_id, title, kind, storage_path, original_filename, mime_type, byte_size, checksum_sha256, uploaded_by)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       returning ${DOCUMENT_COLUMNS}`,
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

  async listLinks(client: PoolClient, tenantId: string, documentId: string): Promise<DocumentLinkSummary[]> {
    const { rows } = await client.query<{
      id: string;
      document_id: string;
      asset_id: string | null;
      site_id: string | null;
      created_at: Date;
    }>(
      `select id, document_id, asset_id, site_id, created_at from document_links
        where tenant_id = $1 and document_id = $2 order by created_at`,
      [tenantId, documentId],
    );
    return rows.map((row) => ({
      id: row.id,
      documentId: row.document_id,
      assetId: row.asset_id,
      siteId: row.site_id,
      createdAt: row.created_at.toISOString(),
    }));
  }
}
