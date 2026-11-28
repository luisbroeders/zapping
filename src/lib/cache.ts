import "server-only";
import { eq, lt } from "drizzle-orm";
import { db } from "@/db";
import { apiCache } from "@/db/schema";

/**
 * Caché de respuestas de APIs externas en PostgreSQL (tabla api_cache),
 * con una capa en memoria por proceso.
 *
 * Estrategia: TTL + stale-if-error. Si la entrada venció, se intenta refrescar;
 * si la API falla y hay un valor viejo, se devuelve el viejo (marcado como stale)
 * para que la landing siga funcionando.
 */
const memory = new Map<string, { value: unknown; expiresAt: number }>();

export interface CachedResult<T> {
  value: T;
  stale: boolean;
  fromCache: boolean;
}

export async function cached<T>(key: string, ttlSeconds: number, loader: () => Promise<T>): Promise<CachedResult<T>> {
  const now = Date.now();

  const mem = memory.get(key);
  if (mem && mem.expiresAt > now) return { value: mem.value as T, stale: false, fromCache: true };

  const row = await db.query.apiCache.findFirst({ where: eq(apiCache.key, key) });
  if (row && row.expiresAt.getTime() > now) {
    memory.set(key, { value: row.value, expiresAt: row.expiresAt.getTime() });
    return { value: row.value as T, stale: false, fromCache: true };
  }

  try {
    const value = await loader();
    const expiresAt = new Date(now + ttlSeconds * 1000);
    await db
      .insert(apiCache)
      .values({ key, value: value as object, expiresAt })
      .onConflictDoUpdate({ target: apiCache.key, set: { value: value as object, expiresAt } });
    memory.set(key, { value, expiresAt: expiresAt.getTime() });
    return { value, stale: false, fromCache: false };
  } catch (err) {
    if (row) return { value: row.value as T, stale: true, fromCache: true };
    throw err;
  }
}

export async function invalidateCache(prefix?: string) {
  memory.clear();
  if (!prefix) {
    await db.delete(apiCache);
    return;
  }
  const rows = await db.select({ key: apiCache.key }).from(apiCache);
  for (const r of rows) if (r.key.startsWith(prefix)) await db.delete(apiCache).where(eq(apiCache.key, r.key));
}

/** Borra entradas vencidas hace más de 7 días. */
export async function pruneCache() {
  await db.delete(apiCache).where(lt(apiCache.expiresAt, new Date(Date.now() - 7 * 86_400_000)));
}
