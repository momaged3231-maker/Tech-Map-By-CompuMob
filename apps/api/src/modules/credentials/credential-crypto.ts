import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

/** 96-bit nonce: the length AES-GCM is defined for, and what the table checks. */
export const NONCE_BYTES = 12;
/** GCM authentication tag, appended to the ciphertext by node's crypto. */
export const TAG_BYTES = 16;
/** A secret longer than this is refused rather than quietly truncated. */
export const MAX_SECRET_LENGTH = 512;

/** The key material is wrong or missing: a configuration fault, not a user error. */
export class CredentialKeyError extends Error {}

/**
 * The ciphertext did not open with this key, this tenant and this asset. Every
 * failure looks the same on purpose: a caller learns nothing about which of the
 * three was wrong.
 */
export class CredentialDecryptionError extends Error {}

export interface SealedSecret {
  readonly ciphertext: Buffer;
  readonly nonce: Buffer;
  readonly keyVersion: number;
}

/** Key version to 32-byte key. A version the ring does not hold cannot be opened. */
export type CredentialKeyring = ReadonlyMap<number, Buffer>;

/**
 * Reads the keyring from the API environment.
 *
 * Accepted shape: `1:<base64 32 bytes>,2:<base64 32 bytes>`, or the same thing as a
 * JSON object. Every key must be 32 bytes: AES-256 is the only strength this code
 * accepts, so a shorter key is a configuration error rather than a weaker secret.
 */
export function parseKeyring(raw: string | undefined): CredentialKeyring {
  const ring = new Map<number, Buffer>();
  if (!raw || raw.trim() === '') return ring;

  const text = raw.trim();
  let pairs: Array<[string, string]>;
  if (text.startsWith('{')) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new CredentialKeyError('TECHMAP_CREDENTIAL_KEYS is not valid JSON');
    }
    if (typeof parsed !== 'object' || parsed === null) {
      throw new CredentialKeyError('TECHMAP_CREDENTIAL_KEYS must be an object of version to key');
    }
    pairs = Object.entries(parsed as Record<string, unknown>).map(([version, key]) => [
      version,
      typeof key === 'string' ? key : '',
    ]);
  } else {
    pairs = text.split(',').map((part) => {
      const at = part.indexOf(':');
      return at === -1 ? ['', ''] : [part.slice(0, at), part.slice(at + 1)];
    });
  }

  for (const [rawVersion, rawKey] of pairs) {
    const version = Number(rawVersion.trim());
    if (!Number.isInteger(version) || version < 1) {
      throw new CredentialKeyError('Every credential key needs a whole version number of 1 or more');
    }
    const key = Buffer.from(rawKey.trim(), 'base64');
    if (key.length !== 32) {
      throw new CredentialKeyError(`Credential key ${version} must be 32 bytes of base64 (AES-256)`);
    }
    ring.set(version, key);
  }
  return ring;
}

/**
 * What the ciphertext is bound to. The tenant and the asset are authenticated but
 * not stored in the ciphertext, so a row moved to another tenant or another asset
 * fails to open instead of revealing a password in the wrong place.
 */
export function additionalData(tenantId: string, assetId: string): Buffer {
  return Buffer.from(`techmap-credential|tenant:${tenantId}|asset:${assetId}`, 'utf8');
}

function keyFor(keyring: CredentialKeyring, version: number): Buffer {
  const key = keyring.get(version);
  if (!key) throw new CredentialKeyError(`No credential key is configured for version ${version}`);
  return key;
}

export function sealSecret(input: {
  secret: string;
  keyring: CredentialKeyring;
  keyVersion: number;
  tenantId: string;
  assetId: string;
}): SealedSecret {
  const secret = input.secret;
  if (secret.length === 0) throw new CredentialKeyError('A credential needs a secret');
  if (secret.length > MAX_SECRET_LENGTH) {
    throw new CredentialKeyError(`A credential secret may not be longer than ${MAX_SECRET_LENGTH} characters`);
  }
  const key = keyFor(input.keyring, input.keyVersion);
  const nonce = randomBytes(NONCE_BYTES);
  const cipher = createCipheriv('aes-256-gcm', key, nonce, { authTagLength: TAG_BYTES });
  cipher.setAAD(additionalData(input.tenantId, input.assetId));
  const body = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return { ciphertext: Buffer.concat([body, tag]), nonce, keyVersion: input.keyVersion };
}

export function openSecret(input: {
  ciphertext: Buffer;
  nonce: Buffer;
  keyVersion: number;
  keyring: CredentialKeyring;
  tenantId: string;
  assetId: string;
}): string {
  const key = input.keyring.get(input.keyVersion);
  if (!key) throw new CredentialKeyError(`No credential key is configured for version ${input.keyVersion}`);
  if (input.nonce.length !== NONCE_BYTES || input.ciphertext.length <= TAG_BYTES) {
    throw new CredentialDecryptionError('The stored credential is not a sealed secret');
  }
  const body = input.ciphertext.subarray(0, input.ciphertext.length - TAG_BYTES);
  const tag = input.ciphertext.subarray(input.ciphertext.length - TAG_BYTES);
  try {
    const decipher = createDecipheriv('aes-256-gcm', key, input.nonce, { authTagLength: TAG_BYTES });
    decipher.setAAD(additionalData(input.tenantId, input.assetId));
    decipher.setAuthTag(tag);
    const plain = Buffer.concat([decipher.update(body), decipher.final()]);
    return plain.toString('utf8');
  } catch {
    // Wrong tenant, wrong asset, wrong key or a tampered row: one answer for all.
    throw new CredentialDecryptionError('The stored credential could not be opened');
  }
}
