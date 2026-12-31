import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { CredentialKeyring } from '../../credentials/credential-crypto';

/**
 * The second secret in a connector's life: the key its commands are signed with.
 *
 * The site token cannot sign anything, because the server keeps only its hash - which is the
 * property that makes revocation a row. So a separate key is issued per connector and handed
 * to the agent once, over the TLS channel its site token already authenticated. From then on
 * every order carries an HMAC over the exact bytes the agent receives, and an agent that
 * cannot reproduce it refuses the order.
 *
 * That is what makes a remote "update" acceptable: the payload names a URL and a checksum, and
 * both are inside the signature, so a forged order cannot point an installer running as
 * LocalSystem at somebody else's file.
 *
 * The key is sealed with the API's credential keyring when one is configured, so a read-only
 * copy of the database cannot mint commands. Without a keyring it is stored as key material
 * and the row says so, which is honest rather than silent.
 */
export const SIGNING_KEY_BYTES = 32;

const NONCE_BYTES = 12;
const TAG_BYTES = 16;

export function issueSigningKey(): Buffer {
  return randomBytes(SIGNING_KEY_BYTES);
}

/**
 * What a sealed key is bound to. A row moved to another tenant or another connector fails to
 * open rather than signing orders in the wrong place.
 */
function additionalData(tenantId: string, tokenId: string): Buffer {
  return Buffer.from(`techmap-connector-command|tenant:${tenantId}|token:${tokenId}`, 'utf8');
}

export interface SealedSigningKey {
  value: string;
  sealed: boolean;
}

export function sealSigningKey(input: {
  key: Buffer;
  tenantId: string;
  tokenId: string;
  keyring: CredentialKeyring;
}): SealedSigningKey {
  const versions = [...input.keyring.keys()].sort((left, right) => right - left);
  const version = versions[0];
  if (version === undefined) {
    return { value: input.key.toString('base64'), sealed: false };
  }

  const key = input.keyring.get(version);
  if (!key) return { value: input.key.toString('base64'), sealed: false };

  const nonce = randomBytes(NONCE_BYTES);
  const cipher = createCipheriv('aes-256-gcm', key, nonce, { authTagLength: TAG_BYTES });
  cipher.setAAD(additionalData(input.tenantId, input.tokenId));
  const body = Buffer.concat([cipher.update(input.key), cipher.final()]);
  const packed = Buffer.concat([nonce, body, cipher.getAuthTag()]);
  return { value: `${version}.${packed.toString('base64')}`, sealed: true };
}

export class SigningKeyUnreadable extends Error {}

export function openSigningKey(input: {
  value: string;
  sealed: boolean;
  tenantId: string;
  tokenId: string;
  keyring: CredentialKeyring;
}): Buffer {
  if (!input.sealed) return Buffer.from(input.value, 'base64');

  const at = input.value.indexOf('.');
  if (at <= 0) throw new SigningKeyUnreadable('The stored signing key is not a sealed key');
  const version = Number(input.value.slice(0, at));
  const key = input.keyring.get(version);
  if (!key) throw new SigningKeyUnreadable(`No credential key is configured for version ${version}`);

  const packed = Buffer.from(input.value.slice(at + 1), 'base64');
  if (packed.length <= NONCE_BYTES + TAG_BYTES) {
    throw new SigningKeyUnreadable('The stored signing key is not a sealed key');
  }

  const nonce = packed.subarray(0, NONCE_BYTES);
  const tag = packed.subarray(packed.length - TAG_BYTES);
  const body = packed.subarray(NONCE_BYTES, packed.length - TAG_BYTES);
  try {
    const decipher = createDecipheriv('aes-256-gcm', key, nonce, { authTagLength: TAG_BYTES });
    decipher.setAAD(additionalData(input.tenantId, input.tokenId));
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(body), decipher.final()]);
  } catch {
    throw new SigningKeyUnreadable('The stored signing key could not be opened');
  }
}

/**
 * The bytes that are signed.
 *
 * Every field is separated by a newline and the payload goes last, so no field can be moved
 * into another: the agent rebuilds this string from exactly what it received, and anything a
 * forger changes - the id, the kind, the expiry, one character of the payload - changes the
 * string and fails the check.
 *
 * The expiry is the wire string, not a re-formatted date: two languages format one instant
 * differently, and a signature over "2026-12-31T05:00:00.000Z" is not a signature over
 * "2026-12-31T05:00:00+00:00".
 */
export function canonicalCommand(input: {
  id: string;
  kind: string;
  expiresAt: string;
  payload: string;
}): string {
  return [input.id, input.kind, input.expiresAt, input.payload].join('\n');
}

export function signCommand(key: Buffer, canonical: string): string {
  return createHmac('sha256', key).update(canonical, 'utf8').digest('base64');
}

/** Constant-time, for the tests and for anything that verifies on this side. */
export function signatureMatches(key: Buffer, canonical: string, signature: string): boolean {
  const expected = Buffer.from(signCommand(key, canonical), 'utf8');
  const given = Buffer.from(signature, 'utf8');
  if (expected.length !== given.length) return false;
  return timingSafeEqual(expected, given);
}
