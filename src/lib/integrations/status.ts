import "server-only";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { integrationLogs, integrationStatus, type IntegrationHealth } from "@/db/schema";

export const SOURCES = ["sports", "youtube", "tmdb", "availability", "tv"] as const;
export type SourceId = (typeof SOURCES)[number];

export const SOURCE_LABELS: Record<SourceId, string> = {
  sports: "Deportes (Olé)",
  youtube: "YouTube Data API",
  tmdb: "TMDB (catálogo y series)",
  availability: "Disponibilidad (TMDB / JustWatch)",
  tv: "Grilla de TV",
};

export async function recordRun(
  source: SourceId,
  result: { health: IntegrationHealth; items: number; error?: string | null; durationMs: number },
) {
  const now = new Date();
  const ok = result.health === "OK" || result.health === "DEMO" || result.health === "DISABLED";
  await db
    .insert(integrationStatus)
    .values({
      source,
      health: result.health,
      lastRunAt: now,
      lastSuccessAt: ok ? now : null,
      lastError: result.error ?? null,
      itemsUpdated: result.items,
      durationMs: result.durationMs,
    })
    .onConflictDoUpdate({
      target: integrationStatus.source,
      set: {
        health: result.health,
        lastRunAt: now,
        ...(ok ? { lastSuccessAt: now } : {}),
        lastError: result.error ?? null,
        itemsUpdated: result.items,
        durationMs: result.durationMs,
      },
    });
  await db.insert(integrationLogs).values({
    source,
    ok,
    message: result.error ?? `${result.health}: ${result.items} ítems en ${result.durationMs} ms`,
  });
}

export async function getStatuses() {
  const rows = await db.select().from(integrationStatus);
  return Object.fromEntries(rows.map((r) => [r.source, r])) as Partial<Record<SourceId, (typeof rows)[number]>>;
}

export async function recentLogs(limit = 30) {
  return db.select().from(integrationLogs).orderBy(desc(integrationLogs.createdAt)).limit(limit);
}

export async function lastSuccess(source: SourceId) {
  const [r] = await db.select().from(integrationStatus).where(eq(integrationStatus.source, source));
  return r?.lastSuccessAt ?? null;
}
