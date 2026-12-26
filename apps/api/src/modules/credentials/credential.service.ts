import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { AUDIT_PORT, type AuditPort } from '../../audit/audit.port';
import { assertCan } from '../../auth/permissions';
import { isUniqueViolation } from '../../common/pg-errors';
import { claimsFor, type RequestContext } from '../../common/request-context';
import { UnitOfWork } from '../../database/unit-of-work';
import { CredentialRepository, type CredentialSummaryRow } from './credential.repository';
import {
  CredentialKeyError,
  CredentialDecryptionError,
  openSecret,
  sealSecret,
  type CredentialKeyring,
} from './credential-crypto';
import { assertMayManageCredential, assertMayRevealCredential } from './credentials.policy';
import type { StepUpResult } from './step-up';

export const CREDENTIAL_KEYRING = Symbol('CREDENTIAL_KEYRING');
export const CREDENTIAL_KEY_VERSION = Symbol('CREDENTIAL_KEY_VERSION');

export interface CredentialView {
  id: string;
  assetId: string;
  label: string;
  username: string;
  createdAt: string;
  updatedAt: string;
  lastRevealedAt: string | null;
}

export interface RevealedCredential {
  id: string;
  assetId: string;
  username: string;
  secret: string;
  revealedAt: string;
}

export interface CredentialInput {
  label: string;
  username: string;
  secret: string;
}

function view(row: CredentialSummaryRow): CredentialView {
  return {
    id: row.id,
    assetId: row.assetId,
    label: row.label,
    username: row.username,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    lastRevealedAt: row.lastRevealedAt ? row.lastRevealedAt.toISOString() : null,
  };
}

/**
 * Stored device credentials.
 *
 * The rules this class holds: a list never carries a secret, a reveal needs a fresh
 * re-authentication, every reveal and every refused reveal is audited, and delete
 * removes the row and the ciphertext rather than flagging it.
 */
@Injectable()
export class CredentialService {
  constructor(
    @Inject(UnitOfWork) private readonly unitOfWork: UnitOfWork | null,
    @Inject(AUDIT_PORT) private readonly audit: AuditPort,
    private readonly repository: CredentialRepository,
    @Inject(CREDENTIAL_KEYRING) private readonly keyring: CredentialKeyring,
    @Inject(CREDENTIAL_KEY_VERSION) private readonly currentKeyVersion: number,
  ) {}

  private get db(): UnitOfWork {
    if (!this.unitOfWork) throw new ServiceUnavailableException('Database is not configured');
    return this.unitOfWork;
  }

  /** A keyring with nothing in it means the feature is off, not broken. */
  private requireKeys(): void {
    if (this.keyring.size === 0 || !this.keyring.has(this.currentKeyVersion)) {
      throw new ServiceUnavailableException({
        message: 'Stored device credentials are not configured on this server',
        code: 'CREDENTIALS_NOT_CONFIGURED',
      });
    }
  }

  async list(context: RequestContext, assetId: string): Promise<CredentialView[]> {
    assertCan(context.role, 'credential', 'read');
    return this.db.withTenantContext(claimsFor(context), async (client) => {
      if (!(await this.repository.assetExists(client, context.tenantId, assetId))) {
        throw new NotFoundException('Asset not found');
      }
      const rows = await this.repository.listByAsset(client, context.tenantId, assetId);
      return rows.map(view);
    });
  }

  async create(context: RequestContext, assetId: string, input: CredentialInput): Promise<CredentialView> {
    assertCan(context.role, 'credential', 'create');
    assertMayManageCredential(context.role);
    this.requireKeys();

    return this.db.withTenantContext(claimsFor(context), async (client) => {
      if (!(await this.repository.assetExists(client, context.tenantId, assetId))) {
        throw new NotFoundException('Asset not found');
      }
      let sealed;
      try {
        sealed = sealSecret({
          secret: input.secret,
          keyring: this.keyring,
          keyVersion: this.currentKeyVersion,
          tenantId: context.tenantId,
          assetId,
        });
      } catch (error) {
        if (error instanceof CredentialKeyError) {
          throw new UnprocessableEntityException({ message: error.message, code: 'CREDENTIAL_SECRET_INVALID' });
        }
        throw error;
      }

      try {
        const created = await this.repository.insert(client, {
          tenantId: context.tenantId,
          assetId,
          label: input.label,
          username: input.username,
          ciphertext: sealed.ciphertext,
          nonce: sealed.nonce,
          keyVersion: sealed.keyVersion,
          userId: context.userId,
        });
        await this.audit.record(client, {
          tenantId: context.tenantId,
          actorUserId: context.userId,
          action: 'asset_credential.created',
          targetType: 'asset_credential',
          targetId: created.id,
          requestId: context.requestId,
          metadata: { assetId, label: created.label, username: created.username, keyVersion: sealed.keyVersion },
        });
        return view(created);
      } catch (error) {
        if (isUniqueViolation(error)) {
          throw new ConflictException({
            message: 'That asset already has a credential with this label',
            code: 'CREDENTIAL_LABEL_TAKEN',
          });
        }
        throw error;
      }
    });
  }

  async update(context: RequestContext, credentialId: string, input: CredentialInput): Promise<CredentialView> {
    assertCan(context.role, 'credential', 'update');
    assertMayManageCredential(context.role);
    this.requireKeys();

    return this.db.withTenantContext(claimsFor(context), async (client) => {
      const existing = await this.repository.findById(client, context.tenantId, credentialId);
      if (!existing) throw new NotFoundException('Credential not found');

      let sealed;
      try {
        sealed = sealSecret({
          secret: input.secret,
          keyring: this.keyring,
          keyVersion: this.currentKeyVersion,
          tenantId: context.tenantId,
          assetId: existing.assetId,
        });
      } catch (error) {
        if (error instanceof CredentialKeyError) {
          throw new UnprocessableEntityException({ message: error.message, code: 'CREDENTIAL_SECRET_INVALID' });
        }
        throw error;
      }

      try {
        const updated = await this.repository.update(client, {
          tenantId: context.tenantId,
          id: credentialId,
          label: input.label,
          username: input.username,
          ciphertext: sealed.ciphertext,
          nonce: sealed.nonce,
          keyVersion: sealed.keyVersion,
          userId: context.userId,
        });
        if (!updated) throw new NotFoundException('Credential not found');
        await this.audit.record(client, {
          tenantId: context.tenantId,
          actorUserId: context.userId,
          action: 'asset_credential.updated',
          targetType: 'asset_credential',
          targetId: updated.id,
          requestId: context.requestId,
          metadata: { assetId: updated.assetId, label: updated.label, keyVersion: sealed.keyVersion },
        });
        return view(updated);
      } catch (error) {
        if (isUniqueViolation(error)) {
          throw new ConflictException({
            message: 'That asset already has a credential with this label',
            code: 'CREDENTIAL_LABEL_TAKEN',
          });
        }
        throw error;
      }
    });
  }

  async remove(context: RequestContext, credentialId: string): Promise<void> {
    assertCan(context.role, 'credential', 'update');
    assertMayManageCredential(context.role);

    await this.db.withTenantContext(claimsFor(context), async (client) => {
      const existing = await this.repository.findById(client, context.tenantId, credentialId);
      if (!existing) throw new NotFoundException('Credential not found');
      const removed = await this.repository.remove(client, context.tenantId, credentialId);
      if (!removed) throw new NotFoundException('Credential not found');
      await this.audit.record(client, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        action: 'asset_credential.deleted',
        targetType: 'asset_credential',
        targetId: credentialId,
        requestId: context.requestId,
        metadata: { assetId: existing.assetId, label: existing.label, username: existing.username },
      });
    });
  }

  /**
   * Reveal: the one path that returns a secret.
   *
   * The step-up result is checked here rather than in the controller so that a
   * refusal is audited in the same place a success is, and so no caller can reach the
   * decryption without passing it.
   */
  async reveal(context: RequestContext, credentialId: string, stepUp: StepUpResult): Promise<RevealedCredential> {
    assertMayRevealCredential(context.role);

    if (!stepUp.ok) {
      await this.auditRefusedReveal(context, credentialId, stepUp.reason);
      throw new ForbiddenException({
        message: 'Re-enter your password to reveal this credential',
        code: 'STEP_UP_REQUIRED',
      });
    }

    this.requireKeys();
    return this.db.withTenantContext(claimsFor(context), async (client) => {
      const existing = await this.repository.findById(client, context.tenantId, credentialId);
      if (!existing) throw new NotFoundException('Credential not found');

      let secret: string;
      try {
        secret = openSecret({
          ciphertext: existing.ciphertext,
          nonce: existing.nonce,
          keyVersion: existing.keyVersion,
          keyring: this.keyring,
          tenantId: context.tenantId,
          assetId: existing.assetId,
        });
      } catch (error) {
        if (error instanceof CredentialDecryptionError || error instanceof CredentialKeyError) {
          await this.audit.record(client, {
            tenantId: context.tenantId,
            actorUserId: context.userId,
            action: 'asset_credential.reveal_failed',
            targetType: 'asset_credential',
            targetId: credentialId,
            requestId: context.requestId,
            metadata: { assetId: existing.assetId, reason: 'could not be opened' },
          });
          throw new ServiceUnavailableException({
            message: 'The stored credential could not be opened',
            code: 'CREDENTIAL_UNREADABLE',
          });
        }
        throw error;
      }

      const revealedAt = await this.repository.markRevealed(client, context.tenantId, credentialId, context.userId);
      await this.audit.record(client, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        action: 'asset_credential.revealed',
        targetType: 'asset_credential',
        targetId: credentialId,
        requestId: context.requestId,
        metadata: { assetId: existing.assetId, label: existing.label, username: existing.username },
      });

      return {
        id: existing.id,
        assetId: existing.assetId,
        username: existing.username,
        secret,
        revealedAt: revealedAt.toISOString(),
      };
    });
  }

  /**
   * A refused reveal is audited on its own, outside the reveal transaction, because
   * the request that failed must leave a trace even though nothing changed.
   */
  async auditRefusedReveal(context: RequestContext, credentialId: string, reason: string): Promise<void> {
    await this.db.withTenantContext(claimsFor(context), async (client) => {
      await this.audit.record(client, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        action: 'asset_credential.reveal_refused',
        targetType: 'asset_credential',
        targetId: credentialId,
        requestId: context.requestId,
        metadata: { reason },
      });
    });
  }
}
