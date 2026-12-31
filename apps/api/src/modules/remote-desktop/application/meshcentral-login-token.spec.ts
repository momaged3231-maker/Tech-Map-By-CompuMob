import { createDecipheriv, randomBytes } from 'node:crypto';
import { encodeAuthCookie, meshcentralUrl, mintLoginToken, normaliseNodeId } from './meshcentral-login-token';

/**
 * The token and the address, tested against the format MeshCentral itself uses.
 *
 * What this proves: the token decrypts back to exactly the payload MeshCentral expects, with the
 * key's first 32 bytes, the '@'/'$' alphabet, and a `time` in seconds. What it does not prove:
 * that a live server accepts it - that was checked against a running MeshCentral by opening
 * `/?login=<token>` and landing in the app rather than on the sign-in form.
 */

/** Decode the way MeshCentral does, so a wrong byte order or alphabet shows up here. */
function decode(token: string, keyHex: string): Record<string, unknown> {
  const key = Buffer.from(keyHex, 'hex');
  const raw = Buffer.from(token.replace(/@/g, '+').replace(/\$/g, '/'), 'base64');
  const decipher = createDecipheriv('aes-256-gcm', key.subarray(0, 32), raw.subarray(0, 12));
  decipher.setAuthTag(raw.subarray(12, 28));
  return JSON.parse(decipher.update(raw.subarray(28)).toString('utf8') + decipher.final('utf8'));
}

const keyHex = randomBytes(80).toString('hex');

describe('mintLoginToken', () => {
  it('round-trips to the payload MeshCentral decodes', () => {
    const now = new Date('2026-12-31T10:00:00.000Z');
    const token = mintLoginToken({ userId: 'user//techmap', keyHex, now });

    expect(decode(token, keyHex)).toEqual({
      u: 'user//techmap',
      a: 3,
      time: Math.floor(now.getTime() / 1000),
    });
  });

  it('never uses the URL-unsafe characters, which is why the alphabet is rewritten', () => {
    for (let i = 0; i < 20; i += 1) {
      const token = mintLoginToken({ userId: 'user//techmap', keyHex });
      expect(token).not.toMatch(/[+/=]/);
    }
  });

  it('is a different token every time, so one cannot be replayed from a screenshot', () => {
    const a = mintLoginToken({ userId: 'user//techmap', keyHex });
    const b = mintLoginToken({ userId: 'user//techmap', keyHex });
    expect(a).not.toEqual(b);
  });

  it('refuses a key that is too short rather than minting something a server will reject', () => {
    expect(() => mintLoginToken({ userId: 'user//techmap', keyHex: 'abcd' })).toThrow(/at least 32 bytes/);
  });
});

describe('meshcentralUrl', () => {
  it('signs in and opens the machine when the node is known', () => {
    const url = meshcentralUrl({ baseUrl: 'https://remote.example.com/', token: 'abc', nodeId: 'node//xyz' });
    expect(url).toBe('https://remote.example.com/?login=abc&gotonode=xyz&viewmode=11');
  });

  it('signs in to the device list when the asset has no agent', () => {
    const url = meshcentralUrl({ baseUrl: 'https://remote.example.com', token: 'abc', nodeId: null });
    expect(url).toBe('https://remote.example.com/?login=abc');
  });

  it('escapes a token containing the @ and $ the format uses', () => {
    const url = meshcentralUrl({ baseUrl: 'https://remote.example.com', token: 'a@b$c', nodeId: null });
    expect(url).toContain('login=a%40b%24c');
  });
});

describe('normaliseNodeId', () => {
  it('takes a bare id, a node// id and a domain-qualified id', () => {
    expect(normaliseNodeId('abc')).toBe('abc');
    expect(normaliseNodeId('node//abc')).toBe('abc');
    expect(normaliseNodeId('node/example/abc')).toBe('abc');
  });

  it('treats nothing as nothing', () => {
    expect(normaliseNodeId(null)).toBeNull();
    expect(normaliseNodeId('')).toBeNull();
    expect(normaliseNodeId('node//')).toBeNull();
  });
});

describe('encodeAuthCookie', () => {
  it('carries the admin user, the empty domain and a creation time', () => {
    const now = new Date('2026-12-31T10:00:00.000Z');
    const cookie = encodeAuthCookie({ userId: 'user//admin', keyHex, now });
    const key = Buffer.from(keyHex, 'hex');
    const raw = Buffer.from(cookie.replace(/@/g, '+').replace(/\$/g, '/'), 'base64');
    const decipher = createDecipheriv('aes-256-gcm', key.subarray(0, 32), raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(12, 28));
    const payload = JSON.parse(decipher.update(raw.subarray(28)).toString('utf8') + decipher.final('utf8'));
    expect(payload).toEqual({ userid: 'user//admin', domainid: '', time: Math.floor(now.getTime() / 1000) });
  });

  it('uses the same URL-safe alphabet as the login token', () => {
    const cookie = encodeAuthCookie({ userId: 'user//admin', keyHex });
    expect(cookie).not.toMatch(/[+/]/);
  });
});
