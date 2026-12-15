import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { buildTestApp } from '../helpers.js';

describe('app', () => {
  it('GET /health returns ok when the DB is reachable', async () => {
    const res = await request(buildTestApp().app).get('/health');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('GET /health returns 503 when the DB is unreachable', async () => {
    const { app, db } = buildTestApp();
    db.close();

    const res = await request(app).get('/health');

    expect(res.status).toBe(503);
    expect(res.body.status).toBe('error');
  });

  it('returns JSON 404 for unknown routes', async () => {
    const res = await request(buildTestApp().app).get('/does-not-exist');

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Not found' });
  });

  it('returns 400 for malformed JSON bodies', async () => {
    const res = await request(buildTestApp().app)
      .post('/api/pictures')
      .set('Content-Type', 'application/json')
      .send('{"broken":');

    expect(res.status).toBe(400);
    expect(res.body).toHaveProperty('error');
  });

  it('does not expose the x-powered-by header', async () => {
    const res = await request(buildTestApp().app).get('/health');

    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});
