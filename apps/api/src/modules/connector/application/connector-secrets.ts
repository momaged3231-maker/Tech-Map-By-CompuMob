import { createHash, randomBytes, randomInt } from 'node:crypto';

/**
 * The two secrets in the connector's life, and the only place they are made.
 *
 * A site token is 32 bytes of CSPRNG output, base64url, prefixed `tm_site_` so it is
 * recognisable in a log without being usable there. It carries no claims: the server
 * looks the hash up, which is what makes revocation a row rather than a waiting game.
 *
 * An enrollment code is 8 characters from an alphabet with no 0/O and no 1/I, because it
 * is read off a screen and typed by a person standing at a machine.
 */
export const SITE_TOKEN_PREFIX = 'tm_site_';

/** Unambiguous: no 0/O, no 1/I. */
const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export const ENROLLMENT_CODE_LENGTH = 8;

export function hashSecret(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export interface IssuedSiteToken {
  /** Returned to the agent exactly once; never stored. */
  token: string;
  /** Stored so a support ticket can name a token without anyone pasting it. */
  prefix: string;
  hash: string;
}

export function issueSiteToken(): IssuedSiteToken {
  const token = `${SITE_TOKEN_PREFIX}${randomBytes(32).toString('base64url')}`;
  return { token, prefix: token.slice(0, 12), hash: hashSecret(token) };
}

export function issueEnrollmentCode(): { code: string; hash: string } {
  let code = '';
  for (let index = 0; index < ENROLLMENT_CODE_LENGTH; index += 1) {
    code += CODE_ALPHABET[randomInt(0, CODE_ALPHABET.length)];
  }
  return { code, hash: hashSecret(code) };
}

/** Uppercase and strip separators, so a code typed as "abcd-efgh" still enrols. */
export function normalizeEnrollmentCode(raw: string): string {
  return raw.replace(/[\s-]/g, '').toUpperCase();
}
