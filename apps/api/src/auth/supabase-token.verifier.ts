import { Injectable, UnauthorizedException } from '@nestjs/common';
import { createRemoteJWKSet, jwtVerify, type JWTPayload, type JWTVerifyGetKey } from 'jose';
import { loadApiEnv } from '../config/env';
import type { TokenVerifier, VerifiedToken } from './token-verifier.port';

/**
 * Verifies Supabase access tokens against the project's public JWKS. No signing
 * secret is held by the API: only public keys, cached per kid by jose.
 *
 * Failures are deliberately indistinguishable to the caller (one 401 message), so
 * a token probing attempt learns nothing about why it was rejected.
 */
@Injectable()
export class SupabaseTokenVerifier implements TokenVerifier {
  private readonly jwks: JWTVerifyGetKey | null;
  private readonly issuer: string;

  constructor() {
    const env = loadApiEnv();
    const base = env.SUPABASE_URL?.replace(/\/+$/, '');
    this.issuer = base ? `${base}/auth/v1` : '';
    this.jwks = base ? createRemoteJWKSet(new URL(`${this.issuer}/.well-known/jwks.json`)) : null;
  }

  async verify(token: string): Promise<VerifiedToken> {
    if (!this.jwks) throw new UnauthorizedException('Authentication is not configured');

    let payload: JWTPayload;
    try {
      const result = await jwtVerify(token, this.jwks, {
        issuer: this.issuer,
        audience: 'authenticated',
        algorithms: ['ES256', 'RS256'],
      });
      payload = result.payload;
    } catch {
      throw new UnauthorizedException('Invalid or expired token');
    }

    if (typeof payload.sub !== 'string' || payload.sub.length === 0) {
      throw new UnauthorizedException('Invalid or expired token');
    }

    const aal = payload.aal === 'aal2' ? 'aal2' : payload.aal === 'aal1' ? 'aal1' : null;
    if (!aal) throw new UnauthorizedException('Invalid or expired token');

    // The newest real authentication, from `amr`. Supabase writes one entry per
    // method used in the session; the latest timestamp is when the person last
    // proved who they are. A refresh does not move it, which is exactly what the
    // credential step-up needs.
    let authenticatedAt: number | undefined;
    if (Array.isArray(payload.amr)) {
      for (const entry of payload.amr) {
        if (typeof entry === 'object' && entry !== null) {
          const stamp = (entry as { timestamp?: unknown }).timestamp;
          if (typeof stamp === 'number' && Number.isFinite(stamp) && stamp > 0) {
            authenticatedAt = authenticatedAt === undefined ? stamp : Math.max(authenticatedAt, stamp);
          }
        }
      }
    }

    // Optional claims are added only when present: exactOptionalPropertyTypes
    // rejects an explicit undefined for an optional property.
    return {
      sub: payload.sub,
      aal,
      role: typeof payload.role === 'string' ? payload.role : 'authenticated',
      issuedAt: typeof payload.iat === 'number' ? payload.iat : 0,
      expiresAt: typeof payload.exp === 'number' ? payload.exp : 0,
      ...(typeof payload.email === 'string' ? { email: payload.email } : {}),
      ...(typeof payload.session_id === 'string' ? { sessionId: payload.session_id } : {}),
      ...(authenticatedAt === undefined ? {} : { authenticatedAt }),
    };
  }
}
