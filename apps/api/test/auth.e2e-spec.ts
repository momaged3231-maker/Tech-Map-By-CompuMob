import type { INestApplication } from '@nestjs/common';
import { UnauthorizedException, VersioningType } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from './../src/app.module';
import { TOKEN_VERIFIER, type VerifiedToken } from './../src/auth/token-verifier.port';

/**
 * Exercises the guard chain end to end with a stubbed verifier, so it runs in CI
 * without a Supabase project. A real login is covered by
 * tests/integration/auth-bff.mjs, which is opt-in.
 */
const verified: VerifiedToken = {
  sub: 'user-1',
  email: 'user@example.test',
  aal: 'aal1',
  role: 'authenticated',
  issuedAt: 1,
  expiresAt: 2,
};

describe('Auth (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(TOKEN_VERIFIER)
      .useValue({
        verify: async (token: string) => {
          if (token === 'good') return verified;
          throw new UnauthorizedException('Invalid or expired token');
        },
      })
      .compile();
    app = moduleFixture.createNestApplication();
    app.enableVersioning({ type: VersioningType.URI, prefix: 'api/v' });
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('rejects /me without a token, in the documented error envelope', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/me').expect(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
    expect(typeof res.body.error.requestId).toBe('string');
  });

  it('rejects /me with a token the verifier refuses', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/me')
      .set('authorization', 'Bearer bad')
      .expect(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('reaches the handler with a valid token and fails closed without a database', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/me')
      .set('authorization', 'Bearer good')
      .expect(503);
    expect(res.body.error.code).toBe('SERVICE_UNAVAILABLE');
  });

  it('keeps the health endpoints public', async () => {
    await request(app.getHttpServer()).get('/api/v1/health').expect(200);
    await request(app.getHttpServer()).get('/api/v1/health/live').expect(200);
  });
});
