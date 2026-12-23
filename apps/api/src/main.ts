import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { API_BASE_PATH } from '@techmap/contracts';
import { AppModule } from './app.module';
import { configureApp } from './app.setup';
import { loadApiEnv, loadEnvFile, parseCorsOrigins } from './config/env';

async function bootstrap(): Promise<void> {
  loadEnvFile();
  const env = loadApiEnv();
  const app = await NestFactory.create(AppModule, { cors: false });

  configureApp(app);
  app.enableCors({
    origin: parseCorsOrigins(env.CORS_ORIGINS),
    credentials: false,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Authorization', 'Content-Type', 'Idempotency-Key', 'X-Request-Id'],
  });

  const openApiConfig = new DocumentBuilder()
    .setTitle('TechMap Internal API')
    .setDescription(
      'Internal application contract (D-22: no public customer API promise in MVP).',
    )
    .setVersion('0.1.0')
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, openApiConfig);
  SwaggerModule.setup('api/docs', app, document);

  await app.listen(env.API_PORT);
  new Logger('Bootstrap').log(
    `TechMap API listening on http://localhost:${env.API_PORT}${API_BASE_PATH}/health ` +
      `(live: ${API_BASE_PATH}/health/live, docs: /api/docs) in ${env.NODE_ENV}`,
  );
}

void bootstrap();
