import { Module } from '@nestjs/common';
import { AuthGuard } from './auth.guard';
import { MembershipRepository } from './membership.repository';
import { MeController } from './presentation/me.controller';
import { SupabaseTokenVerifier } from './supabase-token.verifier';
import { TOKEN_VERIFIER } from './token-verifier.port';

/**
 * Authentication for the API: verify the Supabase access token, expose the claims,
 * resolve memberships. Authorization decisions stay in the use cases and in RLS.
 */
@Module({
  controllers: [MeController],
  providers: [
    { provide: TOKEN_VERIFIER, useClass: SupabaseTokenVerifier },
    AuthGuard,
    MembershipRepository,
  ],
  exports: [AuthGuard, TOKEN_VERIFIER, MembershipRepository],
})
export class AuthModule {}
