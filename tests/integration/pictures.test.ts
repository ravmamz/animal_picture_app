import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { buildTestApp, failingProvider, stubProvider } from '../helpers.js';

describe('POST /api/pictures', () => {
  it('fetches and saves the requested number of pictures', async () => {
    const { app, providers } = buildTestApp();

    const res = await request(app).post('/api/pictures').send({ animal: 'bear', count: 3 });

    expect(res.status).toBe(201);
    expect(res.body.pictures).toHaveLength(3);
    expect(res.body.errors).toBeUndefined();
    expect((providers.bear as ReturnType<typeof stubProvider>).calls).toBe(3);
    for (const picture of res.body.pictures) {
      expect(picture).toMatchObject({
        animal: 'bear',
        contentType: 'image/jpeg',
        imageUrl: `/api/pictures/${picture.id}/image`,
      });
      expect(picture.sizeBytes).toBeGreaterThan(0);
      expect(new Date(picture.createdAt).toString()).not.toBe('Invalid Date');
      expect(picture).not.toHaveProperty('data');
    }
  });

  it('defaults count to 1', async () => {
    const res = await request(buildTestApp().app).post('/api/pictures').send({ animal: 'cat' });

    expect(res.status).toBe(201);
    expect(res.body.pictures).toHaveLength(1);
  });

  it.each([
    [{ animal: 'fish', count: 1 }, /animal must be one of: cat, dog, bear/],
    [{ count: 1 }, /animal/],
    [{ animal: 'dog', count: 0 }, /count must be at least 1/],
    [{ animal: 'dog', count: 11 }, /count must be at most 10/],
    [{ animal: 'dog', count: 2.5 }, /count must be an integer/],
    [{ animal: 'dog', count: '3' }, /count must be an integer/],
  ])('rejects invalid body %j with 400', async (body, message) => {
    const res = await request(buildTestApp().app).post('/api/pictures').send(body);

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(message);
  });

  it('respects a custom max count', async () => {
    const { app } = buildTestApp({}, 3);

    const res = await request(app).post('/api/pictures').send({ animal: 'dog', count: 4 });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/at most 3/);
  });

  it('saves successful pictures and reports errors on partial failure', async () => {
    let call = 0;
    const flaky = stubProvider('dog');
    const { app } = buildTestApp({
      dog: {
        fetchImage: async () => {
          call += 1;
          if (call % 2 === 0) throw new Error('flaky upstream');
          return flaky.fetchImage();
        },
      },
    });

    const res = await request(app).post('/api/pictures').send({ animal: 'dog', count: 4 });

    expect(res.status).toBe(201);
    expect(res.body.pictures).toHaveLength(2);
    expect(res.body.errors).toEqual(['flaky upstream', 'flaky upstream']);
  });

  it('returns 502 when every fetch fails', async () => {
    const { app, repository } = buildTestApp({ cat: failingProvider('cataas down') });

    const res = await request(app).post('/api/pictures').send({ animal: 'cat', count: 2 });

    expect(res.status).toBe(502);
    expect(res.body.errors).toEqual(['cataas down', 'cataas down']);
    expect(repository.findLatest('cat')).toBeUndefined();
  });
});

describe('GET /api/pictures/:animal/latest', () => {
  it('returns the most recently saved picture for that animal only', async () => {
    const { app } = buildTestApp();
    const bears = await request(app).post('/api/pictures').send({ animal: 'bear', count: 3 });
    await request(app).post('/api/pictures').send({ animal: 'dog', count: 1 });

    const res = await request(app).get('/api/pictures/bear/latest');

    expect(res.status).toBe(200);
    const lastBear = bears.body.pictures.reduce((a: { id: number }, b: { id: number }) =>
      a.id > b.id ? a : b,
    );
    expect(res.body).toEqual(lastBear);
  });

  it('returns 404 when no picture of that animal exists', async () => {
    const res = await request(buildTestApp().app).get('/api/pictures/cat/latest');

    expect(res.status).toBe(404);
    expect(res.body.error).toMatch(/No cat picture/);
  });

  it('returns 400 for an unknown animal', async () => {
    const res = await request(buildTestApp().app).get('/api/pictures/fish/latest');

    expect(res.status).toBe(400);
  });
});

describe('image endpoints', () => {
  it('GET /api/pictures/:id/image returns the stored bytes', async () => {
    const { app } = buildTestApp();
    const created = await request(app).post('/api/pictures').send({ animal: 'dog', count: 1 });
    const picture = created.body.pictures[0];

    const res = await request(app).get(picture.imageUrl).buffer(true);

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('image/jpeg');
    expect(res.headers['cache-control']).toContain('immutable');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(Buffer.from(res.body).toString()).toBe('dog-image-1');
  });

  it('GET /api/pictures/:animal/latest/image returns the latest bytes, uncached', async () => {
    const { app } = buildTestApp();
    await request(app).post('/api/pictures').send({ animal: 'cat', count: 2 });

    const res = await request(app).get('/api/pictures/cat/latest/image').buffer(true);

    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(Buffer.from(res.body).toString()).toMatch(/^cat-image-[12]$/);
  });

  it('returns 404 for an unknown id and for an animal without pictures', async () => {
    const { app } = buildTestApp();

    expect((await request(app).get('/api/pictures/999/image')).status).toBe(404);
    expect((await request(app).get('/api/pictures/bear/latest/image')).status).toBe(404);
  });

  it('returns 400 for a non-numeric id', async () => {
    const res = await request(buildTestApp().app).get('/api/pictures/abc/image');

    expect(res.status).toBe(400);
  });
});
