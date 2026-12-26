import { randomBytes } from 'node:crypto';
import {
  CredentialDecryptionError,
  CredentialKeyError,
  NONCE_BYTES,
  openSecret,
  parseKeyring,
  sealSecret,
} from './credential-crypto';

const TENANT = '11111111-1111-1111-1111-111111111111';
const OTHER_TENANT = '22222222-2222-2222-2222-222222222222';
const ASSET = '33333333-3333-3333-3333-333333333333';
const OTHER_ASSET = '44444444-4444-4444-4444-444444444444';

const key = randomBytes(32);
const ring = new Map([[1, key]]);

describe('credential crypto', () => {
  it('opens what it sealed', () => {
    const sealed = sealSecret({ secret: 'hunter2', keyring: ring, keyVersion: 1, tenantId: TENANT, assetId: ASSET });
    expect(sealed.nonce.length).toBe(NONCE_BYTES);
    expect(sealed.ciphertext.toString('utf8')).not.toContain('hunter2');
    const opened = openSecret({
      ciphertext: sealed.ciphertext,
      nonce: sealed.nonce,
      keyVersion: 1,
      keyring: ring,
      tenantId: TENANT,
      assetId: ASSET,
    });
    expect(opened).toBe('hunter2');
  });

  it('uses a new nonce every time, so the same secret is not the same ciphertext', () => {
    const a = sealSecret({ secret: 'same', keyring: ring, keyVersion: 1, tenantId: TENANT, assetId: ASSET });
    const b = sealSecret({ secret: 'same', keyring: ring, keyVersion: 1, tenantId: TENANT, assetId: ASSET });
    expect(a.nonce.equals(b.nonce)).toBe(false);
    expect(a.ciphertext.equals(b.ciphertext)).toBe(false);
  });

  it('refuses to open a row copied to another tenant', () => {
    const sealed = sealSecret({ secret: 'hunter2', keyring: ring, keyVersion: 1, tenantId: TENANT, assetId: ASSET });
    expect(() =>
      openSecret({
        ciphertext: sealed.ciphertext,
        nonce: sealed.nonce,
        keyVersion: 1,
        keyring: ring,
        tenantId: OTHER_TENANT,
        assetId: ASSET,
      }),
    ).toThrow(CredentialDecryptionError);
  });

  it('refuses to open a row copied to another asset', () => {
    const sealed = sealSecret({ secret: 'hunter2', keyring: ring, keyVersion: 1, tenantId: TENANT, assetId: ASSET });
    expect(() =>
      openSecret({
        ciphertext: sealed.ciphertext,
        nonce: sealed.nonce,
        keyVersion: 1,
        keyring: ring,
        tenantId: TENANT,
        assetId: OTHER_ASSET,
      }),
    ).toThrow(CredentialDecryptionError);
  });

  it('refuses a tampered ciphertext', () => {
    const sealed = sealSecret({ secret: 'hunter2', keyring: ring, keyVersion: 1, tenantId: TENANT, assetId: ASSET });
    const tampered = Buffer.from(sealed.ciphertext);
    tampered[0] = (tampered[0] ?? 0) ^ 0xff;
    expect(() =>
      openSecret({
        ciphertext: tampered,
        nonce: sealed.nonce,
        keyVersion: 1,
        keyring: ring,
        tenantId: TENANT,
        assetId: ASSET,
      }),
    ).toThrow(CredentialDecryptionError);
  });

  it('refuses a key version the ring does not hold', () => {
    const sealed = sealSecret({ secret: 'hunter2', keyring: ring, keyVersion: 1, tenantId: TENANT, assetId: ASSET });
    expect(() =>
      openSecret({
        ciphertext: sealed.ciphertext,
        nonce: sealed.nonce,
        keyVersion: 2,
        keyring: ring,
        tenantId: TENANT,
        assetId: ASSET,
      }),
    ).toThrow(CredentialKeyError);
  });

  describe('parseKeyring', () => {
    it('reads version:key pairs', () => {
      const parsed = parseKeyring(`1:${key.toString('base64')},2:${randomBytes(32).toString('base64')}`);
      expect([...parsed.keys()]).toEqual([1, 2]);
    });

    it('reads a JSON object', () => {
      const parsed = parseKeyring(JSON.stringify({ 3: key.toString('base64') }));
      expect(parsed.get(3)?.length).toBe(32);
    });

    it('refuses a key that is not 32 bytes', () => {
      expect(() => parseKeyring(`1:${randomBytes(16).toString('base64')}`)).toThrow(CredentialKeyError);
    });

    it('is empty when unset, which turns the feature off rather than storing in clear', () => {
      expect(parseKeyring(undefined).size).toBe(0);
    });
  });
});
