import type { INestApplication } from '@nestjs/common';
import { VersioningType } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from './../src/app.module';

describe('Customers (e2e, no database)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleFixture.createNestApplication();
    app.enableVersioning({ type: VersioningType.URI, prefix: 'api/v' });
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('requires a bearer token', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/customers').expect(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('requires a bearer token on the sites sub-resource too', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/customers/abc/sites').expect(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('rejects an unauthenticated create before the body is validated', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/customers')
      .send({ name: '' })
      .expect(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });
});
