import type { Animal } from '../animals.js';
import type { PictureMetadata, PictureRepository } from '../db/pictureRepository.js';
import type { ProviderRegistry } from '../providers/types.js';

export interface FetchAndSaveResult {
  pictures: PictureMetadata[];
  errors: string[];
}

/** Runs async tasks with at most `limit` in flight, preserving result order. */
export async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<PromiseSettledResult<R>[]> {
  const results: PromiseSettledResult<R>[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      try {
        results[index] = { status: 'fulfilled', value: await fn(items[index]!, index) };
      } catch (reason) {
        results[index] = { status: 'rejected', reason };
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

export class PictureService {
  constructor(
    private readonly providers: ProviderRegistry,
    private readonly repository: PictureRepository,
    private readonly concurrency = 3,
  ) {}

  /** Fetches `count` pictures and saves each successful download. Partial failures are reported. */
  async fetchAndSave(animal: Animal, count: number): Promise<FetchAndSaveResult> {
    const provider = this.providers[animal];
    const settled = await mapWithConcurrency(
      Array.from({ length: count }),
      this.concurrency,
      async () => {
        const image = await provider.fetchImage();
        return this.repository.insert({
          animal,
          contentType: image.contentType,
          sourceUrl: image.sourceUrl,
          data: image.bytes,
        });
      },
    );

    const pictures: PictureMetadata[] = [];
    const errors: string[] = [];
    for (const result of settled) {
      if (result.status === 'fulfilled') {
        pictures.push(result.value);
      } else {
        errors.push(result.reason instanceof Error ? result.reason.message : String(result.reason));
      }
    }
    // Downloads finish in any order; return pictures in the order they were saved.
    pictures.sort((a, b) => a.id - b.id);
    return { pictures, errors };
  }
}
