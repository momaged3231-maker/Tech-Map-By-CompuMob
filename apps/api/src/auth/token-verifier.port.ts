/** Claims the API trusts after verifying a Supabase access token. */
export interface VerifiedToken {
  sub: string;
  email?: string;
  aal: 'aal1' | 'aal2';
  role: string;
  sessionId?: string;
  issuedAt: number;
  expiresAt: number;
}

export interface TokenVerifier {
  verify(token: string): Promise<VerifiedToken>;
}

export const TOKEN_VERIFIER = Symbol('TOKEN_VERIFIER');
