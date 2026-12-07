import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

const globalForDb = globalThis as unknown as {
  pgClient: ReturnType<typeof postgres> | undefined;
};

function createDbClient() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error(
      "DATABASE_URL n'est pas configuré. Copie .env.example vers .env.local et ajoute l'URL PostgreSQL.",
    );
  }

  const client =
    globalForDb.pgClient ??
    postgres(databaseUrl, {
      prepare: false,
      max: 10,
    });

  if (process.env.NODE_ENV !== "production") {
    globalForDb.pgClient = client;
  }

  return drizzle(client, { schema });
}

export type Database = ReturnType<typeof createDbClient>;

let dbInstance: Database | null = null;

/**
 * Retourne l'instance Drizzle (initialisation lazy pour ne pas casser le build statique).
 */
export function getDb(): Database {
  if (!dbInstance) {
    dbInstance = createDbClient();
  }
  return dbInstance;
}

export * from "./schema";
