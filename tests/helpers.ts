import { createApp } from '../src/app.js';
import { createLogger } from '../src/logger.js';

export function buildTestApp() {
  return createApp({ logger: createLogger('silent') });
}
