import { Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';

/** A row as stored. The ciphertext leaves this type only for the reveal path. */
export interface CredentialRow {
  id: string;
  assetId: string;
  label: string;
  username: string;
  ciphertext: Buffer;
  nonce: Buffer;
  keyVersion: number;
  createdAt: Date;
  updatedAt: Date;
  lastRevealedAt: Date | null;
}

/** What a list may show: no ciphertext, no nonce, no key version. */
export interface CredentialSummaryRow {
  id: string;
  assetId: string;
  label: string;
  username: string;
  createdAt: Date;
  updatedAt: Date;
  lastRevealedAt: Date | null;
}

interface StoredRow {
  id: string;
  asset_id: string;
  label: string;
  username: string;
  ciphertext: Buffer;
  nonce: Buffer;
  key_version: number;
  created_at: Date;
  updated_at: Date;
  last_revealed_at: Date | null;
}

const SUMMARY_COLUMNS = 'id, asset_id, label, username, created_at, updated_at, last_revealed_at';

function toSummary(row: StoredRow): CredentialSummaryRow {
  return {
    id: row.id,
    assetId: row.asset_id,
    label: row.label,
    username: row.username,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    lastRevealedAt: row.last_revealed_at,
  };
}

function toRow(row: StoredRow): CredentialRow {
  return {
    ...toSummary(row),
    ciphertext: row.ciphertext,
    nonce: row.nonce,
    keyVersion: row.key_version,
  };
}

@Injectable()
export class CredentialRepository {
  async assetExists(client: PoolClient, tenantId: string, assetId: string): Promise<boolean> {
    const { rowCount } = await client.query('select 1 from assets where tenant_id = $1 and id = $2', [
      tenantId,
      assetId,
    ]);
    return (rowCount ?? 0) > 0;
  }

  async listByAsset(client: PoolClient, tenantId: string, assetId: string): Promise<CredentialSummaryRow[]> {
    const { rows } = await client.query<StoredRow>(
      `select ${SUMMARY_COLUMNS} from asset_credentials
        where tenant_id = $1 and asset_id = $2
        order by label asc`,
      [tenantId, assetId],
    );
    return rows.map(toSummary);
  }

  async findById(client: PoolClient, tenantId: string, id: string): Promise<CredentialRow | null> {
    const { rows } = await client.query<StoredRow>(
      `select ${SUMMARY_COLUMNS}, ciphertext, nonce, key_version from asset_credentials
        where tenant_id = $1 and id = $2`,
      [tenantId, id],
    );
    return rows.length === 0 ? null : toRow(rows[0] as StoredRow);
  }

  async insert(
    client: PoolClient,
    input: {
      tenantId: string;
      assetId: string;
      label: string;
      username: string;
      ciphertext: Buffer;
      nonce: Buffer;
      keyVersion: number;
      userId: string;
    },
  ): Promise<CredentialSummaryRow> {
    const { rows } = await client.query<StoredRow>(
      `insert into asset_credentials
         (tenant_id, asset_id, label, username, ciphertext, nonce, key_version, created_by, updated_by)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $8)
       returning ${SUMMARY_COLUMNS}`,
      [
        input.tenantId,
        input.assetId,
        input.label,
        input.username,
        input.ciphertext,
        input.nonce,
        input.keyVersion,
        input.userId,
      ],
    );
    return toSummary(rows[0] as StoredRow);
  }

  async update(
    client: PoolClient,
    input: {
      tenantId: string;
      id: string;
      label: string;
      username: string;
      ciphertext: Buffer;
      nonce: Buffer;
      keyVersion: number;
      userId: string;
    },
  ): Promise<CredentialSummaryRow | null> {
    const { rows } = await client.query<StoredRow>(
      `update asset_credentials
          set label = $3, username = $4, ciphertext = $5, nonce = $6, key_version = $7, updated_by = $8
        where tenant_id = $1 and id = $2
        returning ${SUMMARY_COLUMNS}`,
      [input.tenantId, input.id, input.label, input.username, input.ciphertext, input.nonce, input.keyVersion, input.userId],
    );
    return rows.length === 0 ? null : toSummary(rows[0] as StoredRow);
  }

  /** Hard delete. The row and its ciphertext are gone, not flagged. */
  async remove(client: PoolClient, tenantId: string, id: string): Promise<boolean> {
    const { rowCount } = await client.query('delete from asset_credentials where tenant_id = $1 and id = $2', [
      tenantId,
      id,
    ]);
    return (rowCount ?? 0) > 0;
  }

  async markRevealed(client: PoolClient, tenantId: string, id: string, userId: string): Promise<Date> {
    const { rows } = await client.query<{ last_revealed_at: Date }>(
      `update asset_credentials
          set last_revealed_at = now(), last_revealed_by = $3
        where tenant_id = $1 and id = $2
        returning last_revealed_at`,
      [tenantId, id, userId],
    );
    return (rows[0] as { last_revealed_at: Date }).last_revealed_at;
  }
}
