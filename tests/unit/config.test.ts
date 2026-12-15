import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../src/config.js';

describe('loadConfig', () => {
  it('applies defaults when env is empty', () => {
    expect(loadConfig({})).toEqual({
      PORT: 3000,
      DB_PATH: './data/pictures.db',
      UPSTREAM_TIMEOUT_MS: 10_000,
      MAX_COUNT: 10,
      PROVIDER_MODE: 'real',
      LOG_LEVEL: 'info',
    });
  });

  it('coerces numeric values from strings', () => {
    const config = loadConfig({ PORT: '8080', MAX_COUNT: '5' });

    expect(config.PORT).toBe(8080);
    expect(config.MAX_COUNT).toBe(5);
  });

  it('throws on invalid values', () => {
    expect(() => loadConfig({ PORT: 'abc' })).toThrow(/Invalid configuration: PORT/);
    expect(() => loadConfig({ PROVIDER_MODE: 'mock' })).toThrow(/PROVIDER_MODE/);
  });
});
