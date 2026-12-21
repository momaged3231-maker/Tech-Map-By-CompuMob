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

  it('GET /api/v1/health returns enveloped ok payload', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/health').expect(200);
    expect(res.body.data).toMatchObject({ status: 'ok', service: 'techmap-api' });
    expect(typeof res.body.data.timestamp).toBe('string');
    expect(typeof res.body.meta.requestId).toBe('string');
    expect(res.body.meta.requestId.length).toBeGreaterThan(0);
  });
});
