import type { INestApplication } from '@nestjs/common';
import { UnauthorizedException } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from './../src/app.module';
import { configureApp } from './../src/app.setup';
import { TOKEN_VERIFIER, type VerifiedToken } from './../src/auth/token-verifier.port';

/**
 * The validation pass, end to end and without a database.
 *
 * These assertions are the point of the pass: before it, a query string was a
 * TypeScript type that vanished at runtime, so `?includeArchived=yes` meant false and
 * `?siteId=not-a-uuid` reached SQL and came back as a 500. Each test here would have
 * failed on the old code, and none of them needs a tenant or a token that a real
 * verifier would accept.
 */
const verified: VerifiedToken = {
  sub: 'user-1',
  email: 'user@example.test',
  aal: 'aal2',
  role: 'authenticated',
  issuedAt: 1,
  expiresAt: 2,
};

describe('Query and path validation (e2e, no database)', () => {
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
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  const get = (path: string) =>
    request(app.getHttpServer()).get(path).set('authorization', 'Bearer good');

  it('rejects an includeArchived that is not true or false', async () => {
    const res = await get('/api/v1/customers?includeArchived=yes').expect(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('rejects a query key no endpoint declares', async () => {
    const res = await get('/api/v1/customers?bogus=1').expect(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('rejects a siteId that is not a UUID before it reaches SQL', async () => {
    const res = await get('/api/v1/assets?siteId=not-a-uuid').expect(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('rejects a path id that is not a UUID', async () => {
    const res = await get('/api/v1/customers/not-a-uuid').expect(400);
    expect(res.body.error.code).toBe('BAD_REQUEST');
  });

  it('rejects a search for a single character', async () => {
    const res = await get('/api/v1/search?q=a').expect(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('rejects a search with no term at all', async () => {
    const res = await get('/api/v1/search').expect(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('registers a single-record read for every resource that lacked one', async () => {
    const id = '11111111-1111-1111-1111-111111111111';
    const paths = [
      `/api/v1/sites/${id}`,
      `/api/v1/projects/${id}`,
      `/api/v1/locations/${id}`,
      `/api/v1/assets/${id}`,
      `/api/v1/interfaces/${id}`,
      `/api/v1/addresses/${id}`,
      `/api/v1/documents/${id}`,
      `/api/v1/diagrams/${id}`,
      `/api/v1/diagram-nodes/${id}`,
      `/api/v1/diagram-edges/${id}`,
      `/api/v1/networks/${id}`,
      `/api/v1/vlans/${id}`,
      `/api/v1/network-segments/${id}`,
      `/api/v1/connections/${id}`,
      `/api/v1/customers/${id}`,
    ];
    for (const path of paths) {
      // 503 means the route exists, the id parsed and the handler ran out of database:
      // a 404 here would mean the route is missing, which is what this guards.
      const res = await get(path).expect(503);
      expect(res.body.error.code).toBe('SERVICE_UNAVAILABLE');
    }
  });

  it('lets a valid search through to the handler, which then fails closed without a database', async () => {
    const res = await get('/api/v1/search?q=10.20.0.5&types=asset').expect(503);
    expect(res.body.error.code).toBe('SERVICE_UNAVAILABLE');
  });
});
