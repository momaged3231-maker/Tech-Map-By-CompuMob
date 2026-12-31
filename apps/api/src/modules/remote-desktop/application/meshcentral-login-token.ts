import { createCipheriv, randomBytes } from 'node:crypto';

/**
 * A MeshCentral login token: the thing that stops the person signing in twice.
 *
 * MeshCentral accepts `?login=<token>` on its own pages and, if the token verifies, opens the
 * session without a login form. The token is not a JWT and not a signed string - it is an
 * AES-256-GCM encrypted cookie, and the format is MeshCentral's own, taken from its source
 * (`getLoginToken` and `encodeCookie` in meshcentral.js) and confirmed against a running server:
 *
 *   payload  {"u":"user//<name>","a":3,"time":<unix seconds>}
 *   key      the server's login token key, hex, 80 bytes; only the first 32 are used
 *   output   base64(iv[12] || authTag[16] || ciphertext), then '+' -> '@' and '/' -> '$'
 *
 * Two consequences worth knowing before changing anything here:
 *
 *   - The key must be the *same* key the server holds, so it is a deployment secret
 *     (MESHCENTRAL_LOGIN_TOKEN_KEY, the output of `meshcentral --loginTokenKey`), never a
 *     constant and never in the database.
 *   - A token is a login for one account. It is minted per session, handed to one browser in
 *     one URL, and never stored: the session row records who and which machine, not the token.
 */

export interface LoginTokenInput {
  /** The MeshCentral user id, in MeshCentral's own form: `user//name`. */
  userId: string;
  /** The login token key as the server prints it: hex, 160 characters. */
  keyHex: string;
  /** Injectable for tests; defaults to now. */
  now?: Date;
}

/** MeshCentral's `a` value for a time-limited login token. */
const LOGIN_TOKEN_KIND = 3;

export function mintLoginToken(input: LoginTokenInput): string {
  const key = Buffer.from(input.keyHex.trim(), 'hex');
  if (key.length < 32) {
    throw new Error('MESHCENTRAL_LOGIN_TOKEN_KEY must be at least 32 bytes of hex');
  }

  const payload = JSON.stringify({
    u: input.userId,
    a: LOGIN_TOKEN_KIND,
    time: Math.floor((input.now?.getTime() ?? Date.now()) / 1000),
  });

  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key.subarray(0, 32), iv);
  const ciphertext = Buffer.concat([cipher.update(payload, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), ciphertext])
    .toString('base64')
    .replace(/\+/g, '@')
    .replace(/\//g, '$')
    .replace(/=+$/, '');
}

/**
 * The address the iframe loads: MeshCentral's own screen, signed in, on one machine when the
 * asset is known to have an agent on it.
 *
 * `gotonode` takes the node id without its `node//` prefix - that is what MeshCentral's own
 * client builds when it opens a device (`currentNode._id.split('/')[2]`), and `viewmode=11`
 * is the device view it opens with.
 */
export function meshcentralUrl(input: {
  baseUrl: string;
  token: string;
  nodeId?: string | null;
}): string {
  const base = input.baseUrl.replace(/\/+$/, '');
  const params = new URLSearchParams({ login: input.token });
  const nodeId = normaliseNodeId(input.nodeId);
  if (nodeId) {
    params.set('gotonode', nodeId);
    params.set('viewmode', '11');
  }
  return `${base}/?${params.toString()}`;
}

/** Accepts `node//abc`, `node/domain/abc` or a bare id, and returns the bare id. */
export function normaliseNodeId(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (trimmed === '') return null;
  const slash = trimmed.lastIndexOf('/');
  const id = slash === -1 ? trimmed : trimmed.slice(slash + 1);
  return id.length > 0 ? id : null;
}

/**
 * The server-to-server cookie: proof to MeshCentral's control socket that this process may act
 * as an administrator.
 *
 * Same cipher and the same key as the login token, a different payload - MeshCentral's own
 * `encodeCookie`, which its admin console uses. `time` is part of the payload, not decoration:
 * a cookie without it is answered with `noauth`, which is how this was found.
 */
export function encodeAuthCookie(input: { userId: string; keyHex: string; now?: Date }): string {
  const key = Buffer.from(input.keyHex.trim(), 'hex');
  if (key.length < 32) {
    throw new Error('MESHCENTRAL_LOGIN_TOKEN_KEY must be at least 32 bytes of hex');
  }
  const payload = JSON.stringify({
    userid: input.userId,
    domainid: '',
    time: Math.floor((input.now?.getTime() ?? Date.now()) / 1000),
  });
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key.subarray(0, 32), iv);
  const ciphertext = Buffer.concat([cipher.update(payload, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), ciphertext])
    .toString('base64')
    .replace(/\+/g, '@')
    .replace(/\//g, '$');
}
