import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { buildTestApp } from '../helpers.js';

describe('static UI and API docs', () => {
  it('serves the UI at /', async () => {
    const res = await request(buildTestApp().app).get('/');

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/html/);
    expect(res.text).toContain('Animal Picture App');
  });

  it('serves the UI script', async () => {
    const res = await request(buildTestApp().app).get('/app.js');

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/javascript/);
  });

  it('serves the OpenAPI spec reflecting the configured max count', async () => {
    const res = await request(buildTestApp({}, 7).app).get('/api/openapi.json');

    expect(res.status).toBe(200);
    expect(res.body.openapi).toBe('3.0.3');
    expect(Object.keys(res.body.paths)).toEqual(
      expect.arrayContaining([
        '/api/pictures',
        '/api/pictures/{animal}/latest',
        '/api/pictures/{animal}/latest/image',
        '/api/pictures/{id}/image',
        '/health',
      ]),
    );
    const count =
      res.body.paths['/api/pictures'].post.requestBody.content['application/json'].schema.properties
        .count;
    expect(count.maximum).toBe(7);
  });

  it('serves Swagger UI at /api/docs', async () => {
    const res = await request(buildTestApp().app).get('/api/docs/');

    expect(res.status).toBe(200);
    expect(res.text).toContain('swagger-ui');
  });
});
