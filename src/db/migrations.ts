import type Database from 'better-sqlite3';

/** Ordered schema migrations; the index + 1 is the schema version. */
const MIGRATIONS: string[] = [
  `
  CREATE TABLE pictures (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    animal       TEXT    NOT NULL CHECK (animal IN ('cat', 'dog', 'bear')),
    content_type TEXT    NOT NULL,
    size_bytes   INTEGER NOT NULL,
    source_url   TEXT    NOT NULL,
    data         BLOB    NOT NULL,
    created_at   TEXT    NOT NULL
  );
  CREATE INDEX idx_pictures_animal_latest ON pictures (animal, created_at DESC, id DESC);
  `,
];

export function migrate(db: Database.Database): void {
  const current = db.pragma('user_version', { simple: true }) as number;
  const apply = db.transaction(() => {
    for (let version = current; version < MIGRATIONS.length; version++) {
      db.exec(MIGRATIONS[version]!);
    }
    db.pragma(`user_version = ${MIGRATIONS.length}`);
  });
  if (current < MIGRATIONS.length) {
    apply();
  }
}
