import { ANIMALS, type Animal } from '../animals.js';
import type { AnimalProvider, ProviderRegistry } from './types.js';

const EMOJI: Record<Animal, string> = { cat: '🐱', dog: '🐶', bear: '🐻' };

/**
 * Offline providers used for E2E tests and demos (PROVIDER_MODE=fake).
 * Each call returns a unique SVG so "different pictures" behaviour is observable.
 */
export function createFakeProviders(): ProviderRegistry {
  let counter = 0;

  const make = (animal: Animal): AnimalProvider => ({
    fetchImage: async () => {
      counter += 1;
      const hue = (counter * 47) % 360;
      const svg =
        `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200" viewBox="0 0 300 200">` +
        `<rect width="300" height="200" fill="hsl(${hue},70%,80%)"/>` +
        `<text x="150" y="105" font-size="64" text-anchor="middle">${EMOJI[animal]}</text>` +
        `<text x="150" y="170" font-size="20" text-anchor="middle" font-family="sans-serif">` +
        `fake ${animal} #${counter}</text></svg>`;
      return {
        bytes: Buffer.from(svg, 'utf8'),
        contentType: 'image/svg+xml',
        sourceUrl: `fake://${animal}/${counter}`,
      };
    },
  });

  return Object.fromEntries(ANIMALS.map((a) => [a, make(a)])) as ProviderRegistry;
}
