import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { makeProgressRepo } from './progress-repo.ts';
import { makeDrizzleRepo } from './repo.ts';

const migrationsDir = fileURLToPath(new URL('../migrations', import.meta.url));

/** In-memory libSQL database with every migration applied. Node-only, for tests. */
export async function makeTestRepo() {
  const client = createClient({ url: ':memory:' });
  const files = readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();
  for (const file of files) {
    const statements = readFileSync(`${migrationsDir}/${file}`, 'utf8').split('--> statement-breakpoint');
    for (const statement of statements) if (statement.trim()) await client.execute(statement);
  }
  const db = drizzle(client);
  return { repo: makeDrizzleRepo(db), progress: makeProgressRepo(db), db, client };
}
