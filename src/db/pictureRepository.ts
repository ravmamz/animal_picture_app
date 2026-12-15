import type { Animal } from '../animals.js';
import type { Db } from './connection.js';

export interface PictureMetadata {
  id: number;
  animal: Animal;
  contentType: string;
  sizeBytes: number;
  sourceUrl: string;
  createdAt: string;
}

export interface PictureWithData extends PictureMetadata {
  data: Buffer;
}

export interface NewPicture {
  animal: Animal;
  contentType: string;
  sourceUrl: string;
  data: Buffer;
  createdAt?: Date;
}

interface PictureRow {
  id: number;
  animal: Animal;
  content_type: string;
  size_bytes: number;
  source_url: string;
  created_at: string;
  data?: Buffer;
}

const METADATA_COLUMNS = 'id, animal, content_type, size_bytes, source_url, created_at';

function toMetadata(row: PictureRow): PictureMetadata {
  return {
    id: row.id,
    animal: row.animal,
    contentType: row.content_type,
    sizeBytes: row.size_bytes,
    sourceUrl: row.source_url,
    createdAt: row.created_at,
  };
}

export class PictureRepository {
  constructor(private readonly db: Db) {}

  insert(picture: NewPicture): PictureMetadata {
    const createdAt = (picture.createdAt ?? new Date()).toISOString();
    const row = this.db
      .prepare<[string, string, number, string, Buffer, string], PictureRow>(
        `INSERT INTO pictures (animal, content_type, size_bytes, source_url, data, created_at)
         VALUES (?, ?, ?, ?, ?, ?)
         RETURNING ${METADATA_COLUMNS}`,
      )
      .get(
        picture.animal,
        picture.contentType,
        picture.data.length,
        picture.sourceUrl,
        picture.data,
        createdAt,
      );
    return toMetadata(row!);
  }

  findLatest(animal: Animal): PictureMetadata | undefined {
    const row = this.db
      .prepare<[string], PictureRow>(
        `SELECT ${METADATA_COLUMNS} FROM pictures
         WHERE animal = ?
         ORDER BY created_at DESC, id DESC
         LIMIT 1`,
      )
      .get(animal);
    return row && toMetadata(row);
  }

  findByIdWithData(id: number): PictureWithData | undefined {
    const row = this.db
      .prepare<[number], PictureRow>(`SELECT ${METADATA_COLUMNS}, data FROM pictures WHERE id = ?`)
      .get(id);
    return row && { ...toMetadata(row), data: row.data! };
  }

  /** Cheap query used by the health check to confirm the DB is reachable. */
  ping(): boolean {
    return this.db.prepare('SELECT 1 AS ok').get() !== undefined;
  }
}
