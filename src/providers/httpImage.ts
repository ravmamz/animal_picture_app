import type { FetchFn, FetchedImage } from './types.js';

export const ALLOWED_CONTENT_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export class UpstreamError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'UpstreamError';
  }
}

export interface HttpImageOptions {
  fetchFn: FetchFn;
  timeoutMs: number;
  /** Number of additional attempts after the first failure. */
  retries?: number;
}

async function fetchOnce(
  url: string,
  { fetchFn, timeoutMs }: HttpImageOptions,
): Promise<FetchedImage> {
  let res: Response;
  try {
    res = await fetchFn(url, {
      signal: AbortSignal.timeout(timeoutMs),
      headers: { Accept: ALLOWED_CONTENT_TYPES.join(', ') },
      redirect: 'follow',
    });
  } catch (err) {
    throw new UpstreamError(`Request to ${url} failed`, { cause: err });
  }

  if (!res.ok) {
    throw new UpstreamError(`Upstream ${url} responded with HTTP ${res.status}`);
  }

  const contentType = (res.headers.get('content-type') ?? '').split(';')[0]!.trim().toLowerCase();
  if (!ALLOWED_CONTENT_TYPES.includes(contentType)) {
    throw new UpstreamError(`Upstream ${url} returned unsupported content type "${contentType}"`);
  }

  const declaredLength = Number(res.headers.get('content-length'));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_IMAGE_BYTES) {
    throw new UpstreamError(`Upstream ${url} image exceeds ${MAX_IMAGE_BYTES} bytes`);
  }

  const bytes = Buffer.from(await res.arrayBuffer());
  if (bytes.length === 0) {
    throw new UpstreamError(`Upstream ${url} returned an empty body`);
  }
  if (bytes.length > MAX_IMAGE_BYTES) {
    throw new UpstreamError(`Upstream ${url} image exceeds ${MAX_IMAGE_BYTES} bytes`);
  }

  return { bytes, contentType, sourceUrl: url };
}

/** Downloads an image with a timeout, content-type/size validation and retries. */
export async function fetchImageFromUrl(
  url: string,
  options: HttpImageOptions,
): Promise<FetchedImage> {
  const attempts = 1 + (options.retries ?? 1);
  let lastError: unknown;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      return await fetchOnce(url, options);
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError;
}
