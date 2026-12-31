import { fileURLToPath } from 'node:url';
import { Global, Inject, Logger, Module, type OnApplicationShutdown } from '@nestjs/common';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { Pool } from 'pg';
import { config } from '../config.js';

export type Database = PgDatabase<PgQueryResultHKT, Record<string, never>>;

interface Connection {
  db: Database;
  close: () => Promise<void>;
}

const CONNECTION = Symbol('CONNECTION');
export const DATABASE = Symbol('DATABASE');
export const InjectDatabase = () => Inject(DATABASE);

const migrationsFolder = fileURLToPath(new URL('../../drizzle', import.meta.url));

async function connect(): Promise<Connection> {
  if (config.databaseUrl.startsWith('pglite:')) {
    const { PGlite } = await import('@electric-sql/pglite');
    const { drizzle } = await import('drizzle-orm/pglite');
    const { migrate } = await import('drizzle-orm/pglite/migrator');
    const client = new PGlite(config.databaseUrl.slice('pglite:'.length));
    const db = drizzle(client);
    await migrate(db, { migrationsFolder });
    return { db, close: () => client.close() };
  }
  const pool = new Pool({ connectionString: config.databaseUrl });
  pool.on('error', ({ name }) => new Logger('Database').error(`Conexão com o banco caiu: ${name}`));
  const db = drizzle(pool);
  await migrate(db, { migrationsFolder });
  return { db, close: () => pool.end() };
}

@Global()
@Module({
  providers: [
    { provide: CONNECTION, useFactory: connect },
    { provide: DATABASE, inject: [CONNECTION], useFactory: ({ db }: Connection) => db },
  ],
  exports: [DATABASE],
})
export class DatabaseModule implements OnApplicationShutdown {
  constructor(@Inject(CONNECTION) private readonly connection: Connection) {}

  onApplicationShutdown(): Promise<void> {
    return this.connection.close();
  }
}
