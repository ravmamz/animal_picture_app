import { fileURLToPath } from 'node:url';
import express, { type ErrorRequestHandler, type Express } from 'express';
import { pinoHttp } from 'pino-http';
import type { Logger } from 'pino';
import swaggerUi from 'swagger-ui-express';
import type { PictureRepository } from './db/pictureRepository.js';
import { buildOpenApiSpec } from './openapi.js';
import { healthRouter } from './routes/health.js';
import { picturesRouter } from './routes/pictures.js';
import type { PictureService } from './services/pictureService.js';

// Resolves to <project>/public from both src/ (dev, tests) and dist/ (production).
const PUBLIC_DIR = fileURLToPath(new URL('../public', import.meta.url));

export interface AppDependencies {
  logger: Logger;
  repository: PictureRepository;
  service: PictureService;
  maxCount: number;
}

/**
 * Builds the Express application. Kept separate from the server entry point
 * so tests can exercise the app without binding a port.
 */
export function createApp({ logger, repository, service, maxCount }: AppDependencies): Express {
  const app = express();

  app.disable('x-powered-by');
  app.use(pinoHttp({ logger }));
  app.use(express.json({ limit: '10kb' }));

  app.use(healthRouter(repository));
  app.use(picturesRouter({ service, repository, maxCount }));

  const spec = buildOpenApiSpec(maxCount);
  app.get('/api/openapi.json', (_req, res) => {
    res.json(spec);
  });
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(spec));

  app.use(express.static(PUBLIC_DIR));

  app.use((_req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
    const status = typeof err?.status === 'number' ? err.status : 500;
    if (status >= 500) {
      req.log.error({ err }, 'Unhandled error');
    }
    // Hide internal error details from clients for server-side failures.
    const message = status >= 500 ? 'Internal server error' : (err?.message ?? 'Bad request');
    res.status(status).json({ error: message });
  };
  app.use(errorHandler);

  return app;
}
