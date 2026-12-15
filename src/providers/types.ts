import type { Animal } from '../animals.js';

export interface FetchedImage {
  bytes: Buffer;
  contentType: string;
  sourceUrl: string;
}

/** A source of random pictures for one animal. */
export interface AnimalProvider {
  fetchImage(): Promise<FetchedImage>;
}

export type ProviderRegistry = Record<Animal, AnimalProvider>;

/** Minimal fetch signature, injectable so providers can be tested without network. */
export type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;
