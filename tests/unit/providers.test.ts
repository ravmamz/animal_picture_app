import { describe, expect, it, vi } from 'vitest';
import { createFakeProviders } from '../../src/providers/fakeProviders.js';
import {
  fetchImageFromUrl,
  MAX_IMAGE_BYTES,
  UpstreamError,
} from '../../src/providers/httpImage.js';
import {
  createRealProviders,
  MAX_SIZE,
  MIN_SIZE,
  randomSizeUrl,
} from '../../src/providers/realProviders.js';
import type { FetchFn } from '../../src/providers/types.js';

function imageResponse(body = 'img', contentType = 'image/jpeg', status = 200): Response {
  return new Response(body, { status, headers: { 'content-type': contentType } });
}

describe('randomSizeUrl', () => {
  it('appends random width/height within bounds', () => {
    for (let i = 0; i < 50; i++) {
      const match = randomSizeUrl('https://placebear.com').match(/\/(\d+)\/(\d+)$/);
      const [width, height] = [Number(match![1]), Number(match![2])];
      expect(width).toBeGreaterThanOrEqual(MIN_SIZE);
      expect(width).toBeLessThanOrEqual(MAX_SIZE);
      expect(height).toBeGreaterThanOrEqual(MIN_SIZE);
      expect(height).toBeLessThanOrEqual(MAX_SIZE);
    }
  });

  it('produces different URLs across calls', () => {
    const urls = new Set(Array.from({ length: 20 }, () => randomSizeUrl('https://placebear.com')));
    expect(urls.size).toBeGreaterThan(1);
  });
});

describe('createRealProviders', () => {
  it.each([
    ['cat', 'https://cataas.com/cat?rand=300'],
    ['dog', 'https://place.dog/300/300'],
    ['bear', 'https://placebear.com/300/300'],
  ] as const)('%s provider calls %s', async (animal, expectedUrl) => {
    const fetchFn = vi.fn<FetchFn>(async () => imageResponse());
    const providers = createRealProviders({ fetchFn, timeoutMs: 1000, randomInt: () => 300 });

    const image = await providers[animal].fetchImage();

    expect(fetchFn).toHaveBeenCalledWith(expectedUrl, expect.any(Object));
    expect(image.sourceUrl).toBe(expectedUrl);
    expect(image.contentType).toBe('image/jpeg');
  });
});

describe('fetchImageFromUrl', () => {
  const url = 'https://example.test/img';

  it('returns bytes and normalized content type', async () => {
    const fetchFn = vi.fn<FetchFn>(async () => imageResponse('hello', 'image/PNG; charset=binary'));

    const image = await fetchImageFromUrl(url, { fetchFn, timeoutMs: 1000 });

    expect(image).toEqual({
      bytes: Buffer.from('hello'),
      contentType: 'image/png',
      sourceUrl: url,
    });
  });

  it('retries once and succeeds on the second attempt', async () => {
    const fetchFn = vi
      .fn<FetchFn>()
      .mockRejectedValueOnce(new Error('ECONNRESET'))
      .mockResolvedValueOnce(imageResponse());

    await expect(fetchImageFromUrl(url, { fetchFn, timeoutMs: 1000 })).resolves.toBeDefined();
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('gives up after the configured retries', async () => {
    const fetchFn = vi.fn<FetchFn>(async () => imageResponse('', 'image/jpeg', 503));

    await expect(fetchImageFromUrl(url, { fetchFn, timeoutMs: 1000, retries: 2 })).rejects.toThrow(
      /HTTP 503/,
    );
    expect(fetchFn).toHaveBeenCalledTimes(3);
  });

  it('rejects non-image content types', async () => {
    const fetchFn = vi.fn<FetchFn>(async () => imageResponse('<html>', 'text/html'));

    await expect(fetchImageFromUrl(url, { fetchFn, timeoutMs: 1000, retries: 0 })).rejects.toThrow(
      UpstreamError,
    );
  });

  it('rejects SVG from upstreams (could carry scripts)', async () => {
    const fetchFn = vi.fn<FetchFn>(async () => imageResponse('<svg/>', 'image/svg+xml'));

    await expect(fetchImageFromUrl(url, { fetchFn, timeoutMs: 1000, retries: 0 })).rejects.toThrow(
      /unsupported content type/,
    );
  });

  it('rejects empty and oversized bodies', async () => {
    const empty = vi.fn<FetchFn>(async () => imageResponse(''));
    const huge = vi.fn<FetchFn>(
      async () =>
        new Response('x', {
          headers: { 'content-type': 'image/jpeg', 'content-length': String(MAX_IMAGE_BYTES + 1) },
        }),
    );

    await expect(
      fetchImageFromUrl(url, { fetchFn: empty, timeoutMs: 1000, retries: 0 }),
    ).rejects.toThrow(/empty body/);
    await expect(
      fetchImageFromUrl(url, { fetchFn: huge, timeoutMs: 1000, retries: 0 }),
    ).rejects.toThrow(/exceeds/);
  });

  it('aborts requests that exceed the timeout', async () => {
    const fetchFn: FetchFn = (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(init.signal!.reason));
      });

    await expect(fetchImageFromUrl(url, { fetchFn, timeoutMs: 20, retries: 0 })).rejects.toThrow(
      /failed/,
    );
  });
});

describe('createFakeProviders', () => {
  it('returns a distinct SVG for every call', async () => {
    const providers = createFakeProviders();

    const a = await providers.bear.fetchImage();
    const b = await providers.bear.fetchImage();

    expect(a.contentType).toBe('image/svg+xml');
    expect(a.bytes.toString()).toContain('fake bear');
    expect(a.bytes.equals(b.bytes)).toBe(false);
    expect(a.sourceUrl).not.toBe(b.sourceUrl);
  });
});
