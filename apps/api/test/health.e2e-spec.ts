import type { INestApplication } from '@nestjs/common';
import { VersioningType } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from './../src/app.module';

describe('Health (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    app.enableVersioning({ type: VersioningType.URI, prefix: 'api/v' });
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /api/v1/health returns the readiness envelope', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/health').expect(200);
    expect(res.body.data).toMatchObject({ status: 'ok', service: 'techmap-api' });
    expect(typeof res.body.data.timestamp).toBe('string');
    expect(typeof res.body.data.uptimeSeconds).toBe('number');
    expect(res.body.data.checks).toEqual({});
    expect(typeof res.body.meta.requestId).toBe('string');
    expect(res.body.meta.requestId.length).toBeGreaterThan(0);
  });

  it('GET /api/v1/health/live returns the liveness envelope', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/health/live').expect(200);
    expect(res.body.data).toMatchObject({ status: 'ok', service: 'techmap-api' });
    expect(typeof res.body.meta.requestId).toBe('string');
  });

  it('propagates a client request id', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/health/live')
      .set('x-request-id', 'client-trace-1')
      .expect(200);
    expect(res.body.meta.requestId).toBe('client-trace-1');
    expect(res.headers['x-request-id']).toBe('client-trace-1');
  });

  it('returns the documented error envelope for an unknown route', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/not-a-route').expect(404);
    expect(res.body.error).toBeDefined();
    expect(res.body.error.code).toBe('NOT_FOUND');
    expect(typeof res.body.error.message).toBe('string');
    expect(typeof res.body.error.requestId).toBe('string');
    expect(res.body.data).toBeUndefined();
  });
});
