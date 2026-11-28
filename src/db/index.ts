import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

/**
 * Cliente de base de datos. Se reutiliza entre hot-reloads en desarrollo
 * para no agotar conexiones.
 */
const globalForDb = globalThis as unknown as { __zappingPool?: Pool };

function createPool() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("Falta DATABASE_URL. Revisá tu archivo .env (ver .env.example).");
  return new Pool({ connectionString: url, max: 10, idleTimeoutMillis: 30_000 });
}

export const pool = globalForDb.__zappingPool ?? createPool();
if (process.env.NODE_ENV !== "production") globalForDb.__zappingPool = pool;

export const db = drizzle(pool, { schema, casing: "snake_case" });
export type Db = typeof db;
export { schema };
