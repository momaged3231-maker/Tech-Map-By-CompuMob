import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import type { PoolClient } from 'pg';
import type { AuditPort } from '../../audit/audit.port';
import type { RequestContext } from '../../common/request-context';
import type { UnitOfWork } from '../../database/unit-of-work';
import type { CredentialRepository, CredentialRow, CredentialSummaryRow } from './credential.repository';
import { sealSecret } from './credential-crypto';
import { CredentialService } from './credential.service';

const TENANT = '11111111-1111-1111-1111-111111111111';
const USER = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const ASSET = '33333333-3333-3333-3333-333333333333';
const CREDENTIAL = '55555555-5555-5555-5555-555555555555';
const NOW = new Date('2026-12-26T06:00:00Z');

const keyring = new Map([[1, randomBytes(32)]]);

function context(role = 'engineer'): RequestContext {
  return { userId: USER, aal: 'aal1', tenantId: TENANT, role, requestId: 'req-1' };
}

function summary(overrides: Partial<CredentialSummaryRow> = {}): CredentialSummaryRow {
  return {
    id: CREDENTIAL,
    assetId: ASSET,
    label: 'Web admin',
    username: 'admin',
    createdAt: NOW,
    updatedAt: NOW,
    lastRevealedAt: null,
    ...overrides,
  };
}

function stored(): CredentialRow {
  const sealed = sealSecret({ secret: 'correct-horse', keyring, keyVersion: 1, tenantId: TENANT, assetId: ASSET });
  return { ...summary(), ciphertext: sealed.ciphertext, nonce: sealed.nonce, keyVersion: sealed.keyVersion };
}

function build(role = 'engineer') {
  const client = {} as unknown as PoolClient;
  const unitOfWork = {
    withTenantContext: <T>(_claims: unknown, work: (c: PoolClient) => Promise<T>): Promise<T> => work(client),
  } as unknown as UnitOfWork;
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const repository = {
    assetExists: jest.fn().mockResolvedValue(true),
    listByAsset: jest.fn().mockResolvedValue([summary()]),
    findById: jest.fn().mockResolvedValue(stored()),
    insert: jest.fn().mockResolvedValue(summary()),
    update: jest.fn().mockResolvedValue(summary()),
    remove: jest.fn().mockResolvedValue(true),
    markRevealed: jest.fn().mockResolvedValue(NOW),
  };
  const service = new CredentialService(
    unitOfWork,
    audit as unknown as AuditPort,
    repository as unknown as CredentialRepository,
    keyring,
    1,
  );
  return { service, audit, repository, context: context(role) };
}

describe('CredentialService', () => {
  it('never puts a secret or a ciphertext in a list', async () => {
    const { service, context: ctx } = build();
    const rows = await service.list(ctx, ASSET);
    expect(rows).toHaveLength(1);
    const body = JSON.stringify(rows);
    expect(body).not.toContain('ciphertext');
    expect(body).not.toContain('nonce');
    expect(body).not.toContain('keyVersion');
    expect(body).not.toContain('secret');
  });

  it('refuses a reveal without a step-up and audits the refusal', async () => {
    const { service, audit, repository, context: ctx } = build();
    await expect(service.reveal(ctx, CREDENTIAL, { ok: false, reason: 'missing' })).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(repository.findById).not.toHaveBeenCalled();
    expect(audit.record).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ action: 'asset_credential.reveal_refused', actorUserId: USER, targetId: CREDENTIAL }),
    );
  });

  it('reveals the secret with a fresh step-up and records who did it', async () => {
    const { service, audit, repository, context: ctx } = build();
    const revealed = await service.reveal(ctx, CREDENTIAL, { ok: true, userId: USER, authenticatedAt: 1_800_000_000 });
    expect(revealed.secret).toBe('correct-horse');
    expect(revealed.username).toBe('admin');
    expect(repository.markRevealed).toHaveBeenCalledWith(expect.anything(), TENANT, CREDENTIAL, USER);
    expect(audit.record).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ action: 'asset_credential.revealed', targetId: CREDENTIAL }),
    );
    expect(JSON.stringify(audit.record.mock.calls)).not.toContain('correct-horse');
  });

  it('stops a viewer before any decryption happens', async () => {
    const { service, repository, context: ctx } = build('viewer');
    await expect(
      service.reveal(ctx, CREDENTIAL, { ok: true, userId: USER, authenticatedAt: 1_800_000_000 }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(repository.findById).not.toHaveBeenCalled();
  });

  it('stores the secret sealed, never in clear', async () => {
    const { service, repository, context: ctx } = build();
    await service.create(ctx, ASSET, { label: 'Web admin', username: 'admin', secret: 'correct-horse' });
    // insert(client, input): the sealed value is the second argument.
    const call = repository.insert.mock.calls[0] as unknown as [unknown, { ciphertext: Buffer; nonce: Buffer }];
    expect(call[1].ciphertext.toString('utf8')).not.toContain('correct-horse');
    expect(call[1].nonce.length).toBe(12);
  });

  it('deletes the row rather than flagging it', async () => {
    const { service, repository, audit, context: ctx } = build();
    await service.remove(ctx, CREDENTIAL);
    expect(repository.remove).toHaveBeenCalledWith(expect.anything(), TENANT, CREDENTIAL);
    expect(audit.record).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ action: 'asset_credential.deleted', targetId: CREDENTIAL }),
    );
  });

  it('answers not found for an asset in another tenant', async () => {
    const { service, repository, context: ctx } = build();
    repository.assetExists.mockResolvedValue(false);
    await expect(service.list(ctx, ASSET)).rejects.toBeInstanceOf(NotFoundException);
  });
});
