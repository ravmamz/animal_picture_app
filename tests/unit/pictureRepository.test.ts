import { describe, expect, it } from 'vitest';
import { openDatabase } from '../../src/db/connection.js';
import { PictureRepository } from '../../src/db/pictureRepository.js';

function newRepo() {
  return new PictureRepository(openDatabase(':memory:'));
}

const base = { contentType: 'image/jpeg', sourceUrl: 'https://example.test/x' };

describe('PictureRepository', () => {
  it('inserts a picture and returns its metadata without the bytes', () => {
    const repo = newRepo();

    const saved = repo.insert({ ...base, animal: 'cat', data: Buffer.from('abc') });

    expect(saved).toEqual({
      id: 1,
      animal: 'cat',
      contentType: 'image/jpeg',
      sizeBytes: 3,
      sourceUrl: 'https://example.test/x',
      createdAt: expect.any(String),
    });
  });

  it('round-trips image bytes', () => {
    const repo = newRepo();
    const data = Buffer.from([0xff, 0xd8, 0x00, 0x01, 0xff]);

    const { id } = repo.insert({ ...base, animal: 'dog', data });

    expect(repo.findByIdWithData(id)?.data.equals(data)).toBe(true);
  });

  it('findLatest returns the newest picture by created_at', () => {
    const repo = newRepo();
    repo.insert({ ...base, animal: 'bear', data: Buffer.from('new'), createdAt: new Date(2000) });
    const older = repo.insert({
      ...base,
      animal: 'bear',
      data: Buffer.from('old'),
      createdAt: new Date(1000),
    });

    expect(repo.findLatest('bear')?.id).not.toBe(older.id);
    expect(repo.findLatest('bear')?.createdAt).toBe(new Date(2000).toISOString());
  });

  it('findLatest breaks created_at ties with the highest id', () => {
    const repo = newRepo();
    const sameTime = new Date(5000);
    repo.insert({ ...base, animal: 'cat', data: Buffer.from('a'), createdAt: sameTime });
    const second = repo.insert({
      ...base,
      animal: 'cat',
      data: Buffer.from('b'),
      createdAt: sameTime,
    });

    expect(repo.findLatest('cat')?.id).toBe(second.id);
  });

  it('findLatest filters by animal and returns undefined when empty', () => {
    const repo = newRepo();
    repo.insert({ ...base, animal: 'dog', data: Buffer.from('a') });

    expect(repo.findLatest('cat')).toBeUndefined();
    expect(repo.findLatest('dog')?.animal).toBe('dog');
  });

  it('rejects animals outside the allowed set at the DB level', () => {
    const repo = newRepo();

    expect(() => repo.insert({ ...base, animal: 'fish' as never, data: Buffer.from('a') })).toThrow(
      /CHECK constraint/,
    );
  });
});
