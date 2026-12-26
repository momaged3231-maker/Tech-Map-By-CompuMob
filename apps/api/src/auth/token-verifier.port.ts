/** Claims the API trusts after verifying a Supabase access token. */
export interface VerifiedToken {
  sub: string;
  email?: string;
  aal: 'aal1' | 'aal2';
  role: string;
  sessionId?: string;
  issuedAt: number;
  expiresAt: number;
  /**
   * When the person last actually proved who they are (the newest `amr` timestamp),
   * not when this token was minted: a refreshed token keeps the old moment. Absent
   * when the token does not carry it, and a step-up then fails closed.
   */
  authenticatedAt?: number;
}

export interface TokenVerifier {
  verify(token: string): Promise<VerifiedToken>;
}

export const TOKEN_VERIFIER = Symbol('TOKEN_VERIFIER');
