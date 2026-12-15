import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { openDatabase } from './db/connection.js';
import { PictureRepository } from './db/pictureRepository.js';
import { createLogger } from './logger.js';
import { createFakeProviders } from './providers/fakeProviders.js';
import { createRealProviders } from './providers/realProviders.js';
import { PictureService } from './services/pictureService.js';

const config = loadConfig();
const logger = createLogger(config.LOG_LEVEL);

const db = openDatabase(config.DB_PATH);
const repository = new PictureRepository(db);
const providers =
  config.PROVIDER_MODE === 'fake'
    ? createFakeProviders()
    : createRealProviders({ fetchFn: fetch, timeoutMs: config.UPSTREAM_TIMEOUT_MS, retries: 1 });
const service = new PictureService(providers, repository);

const app = createApp({ logger, repository, service, maxCount: config.MAX_COUNT });

const server = app.listen(config.PORT, () => {
  logger.info(
    { port: config.PORT, dbPath: config.DB_PATH, providerMode: config.PROVIDER_MODE },
    'Animal Picture App listening',
  );
});

function shutdown(signal: string): void {
  logger.info({ signal }, 'Shutting down');
  server.close(() => {
    db.close();
    process.exit(0);
  });
  // Force exit if connections do not close in time.
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
