import type { INestApplication } from '@nestjs/common';
import { ValidationPipe, VersioningType } from '@nestjs/common';
import { ApiExceptionFilter } from './common/filters/api-exception.filter';
import { requestIdMiddleware } from './common/http/request-id.middleware';

/**
 * Transport wiring shared by the real bootstrap and the e2e test app, so the
 * tests run the same pipeline the server runs: resolve the request id first,
 * then validate input, then render every error through the one filter.
 *
 * This lives outside main.ts because the e2e suite builds its own application
 * from AppModule; without it the tests exercised a different pipeline than
 * production, which is how the request-id header and the 404 envelope slipped
 * through the first run.
 */
export function configureApp(app: INestApplication): void {
  app.use(requestIdMiddleware);
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.useGlobalFilters(new ApiExceptionFilter());
  app.enableVersioning({ type: VersioningType.URI, prefix: 'api/v' });
}
