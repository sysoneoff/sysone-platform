import { DatabaseSync } from 'node:sqlite';
import { readFileSync, mkdirSync, chmodSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
export const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..',
);
export function localDB(dir) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = path.join(dir, 'platform.sqlite');
  const conn = new DatabaseSync(file);
  chmodSync(file, 0o600);
  conn.exec(
    'PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000',
  );
  for (const name of [
    'schema.sql',
    'migrations/project_one_design.sql',
    'migrations/project_one_platform.sql',
    'migrations/project_one_codes.sql',
    'migrations/project_one_external.sql',
    'migrations/project_one_multiplayer.sql',
    'migrations/project_one_game_lobbies.sql',
    'migrations/project_one_game_integrations.sql',
  ]) {
    const script = readFileSync(path.join(root, 'database', name), 'utf8');
    conn.exec('BEGIN IMMEDIATE');
    try {
      conn.exec(script);
      conn.exec('COMMIT');
    } catch (e) {
      conn.exec('ROLLBACK');
      throw e;
    }
  }
  return {
    conn,
    first: async (q, ...p) => conn.prepare(q).get(...p),
    all: async (q, ...p) => conn.prepare(q).all(...p),
    batch: async (statements) => {
      conn.exec('BEGIN IMMEDIATE');
      try {
        const r = statements.map(([q, ...p]) => conn.prepare(q).run(...p));
        conn.exec('COMMIT');
        return r;
      } catch (e) {
        conn.exec('ROLLBACK');
        throw e;
      }
    },
  };
}
