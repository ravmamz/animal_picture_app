import { createApp } from '../src/app.js';
import { openDatabase } from '../src/db/connection.js';
import { PictureRepository } from '../src/db/pictureRepository.js';
import { createLogger } from '../src/logger.js';
import type { AnimalProvider, ProviderRegistry } from '../src/providers/types.js';
import { PictureService } from '../src/services/pictureService.js';

/** Provider that returns a distinct fake JPEG payload on each call. */
export function stubProvider(animal: string): AnimalProvider & { calls: number } {
  const provider = {
    calls: 0,
    fetchImage: async () => {
      provider.calls += 1;
      return {
        bytes: Buffer.from(`${animal}-image-${provider.calls}`),
        contentType: 'image/jpeg',
        sourceUrl: `https://example.test/${animal}/${provider.calls}`,
      };
    },
  };
  return provider;
}

export function failingProvider(message = 'upstream down'): AnimalProvider {
  return {
    fetchImage: async () => {
      throw new Error(message);
    },
  };
}

export function buildTestApp(overrides: Partial<ProviderRegistry> = {}, maxCount = 10) {
  const db = openDatabase(':memory:');
  const repository = new PictureRepository(db);
  const providers: ProviderRegistry = {
    cat: stubProvider('cat'),
    dog: stubProvider('dog'),
    bear: stubProvider('bear'),
    ...overrides,
  };
  const service = new PictureService(providers, repository);
  const app = createApp({ logger: createLogger('silent'), repository, service, maxCount });
  return { app, db, repository, providers };
}
