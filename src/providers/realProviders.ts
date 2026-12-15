import { fetchImageFromUrl, type HttpImageOptions } from './httpImage.js';
import type { AnimalProvider, ProviderRegistry } from './types.js';

export const MIN_SIZE = 200;
export const MAX_SIZE = 600;

export type RandomInt = (min: number, max: number) => number;

/** Inclusive random integer in [min, max]. */
export const defaultRandomInt: RandomInt = (min, max) =>
  min + Math.floor(Math.random() * (max - min + 1));

/**
 * Builds a "{base}/{width}/{height}" URL with random dimensions.
 * placebear.com returns the same image for the same size, so randomizing the
 * size is what makes repeated fetches return different pictures.
 */
export function randomSizeUrl(baseUrl: string, randomInt: RandomInt = defaultRandomInt): string {
  const width = randomInt(MIN_SIZE, MAX_SIZE);
  const height = randomInt(MIN_SIZE, MAX_SIZE);
  return `${baseUrl}/${width}/${height}`;
}

export interface RealProviderOptions extends HttpImageOptions {
  randomInt?: RandomInt;
}

export function createRealProviders(options: RealProviderOptions): ProviderRegistry {
  const randomInt = options.randomInt ?? defaultRandomInt;

  const cat: AnimalProvider = {
    // placekitten.com is offline; cataas.com returns a random cat on every call.
    // The cache-busting query avoids receiving a cached response for repeated calls.
    fetchImage: () =>
      fetchImageFromUrl(`https://cataas.com/cat?rand=${randomInt(0, 1_000_000_000)}`, options),
  };

  const dog: AnimalProvider = {
    fetchImage: () => fetchImageFromUrl(randomSizeUrl('https://place.dog', randomInt), options),
  };

  const bear: AnimalProvider = {
    fetchImage: () => fetchImageFromUrl(randomSizeUrl('https://placebear.com', randomInt), options),
  };

  return { cat, dog, bear };
}
