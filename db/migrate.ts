import fs from 'node:fs';
import path from 'node:path';
import { getDb, withTransaction } from './client.ts';

const MIGRATIONS_DIR = path.resolve(process.cwd(), 'db', 'migrations');

export function runMigrations(): string[] {
  const db = getDb();

  db.exec(`
    CREATE TABLE IF NOT EXISTS _migrations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      filename TEXT NOT NULL UNIQUE,
      applied_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  if (!fs.existsSync(MIGRATIONS_DIR)) {
    return [];
  }

  const files = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  const appliedStmt = db.prepare('SELECT filename FROM _migrations');
  const appliedRows = appliedStmt.all() as { filename: string }[];
  const appliedSet = new Set(appliedRows.map((r) => r.filename));

  const newlyApplied: string[] = [];

  for (const file of files) {
    if (appliedSet.has(file)) continue;

    const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
    withTransaction((txDb) => {
      txDb.exec(sql);
      txDb.prepare('INSERT INTO _migrations (filename) VALUES (?)').run(file);
    });
    newlyApplied.push(file);
  }

  return newlyApplied;
}

// Allow running standalone via `npm run db:migrate`
const invokedDirectly =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename);

if (invokedDirectly) {
  const applied = runMigrations();
  console.log(
    applied.length > 0
      ? `Applied migrations: ${applied.join(', ')}`
      : 'Database schema is already up to date.'
  );
}
