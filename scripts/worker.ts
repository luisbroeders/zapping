/**
 * Worker de tareas programadas para self-hosting (VPS, Docker, Railway…).
 *   npm run worker
 * En Vercel no hace falta: se usa vercel.json → /api/cron/sync.
 *
 * Frecuencias pensadas para respetar cuotas:
 *  - Deportes: cada 5 min (estado en vivo)
 *  - YouTube: cada 15 min (~4 unidades por canal por corrida)
 *  - TV: cada hora
 *  - TMDB: cada 6 h · Disponibilidad: cada 12 h
 */
import "dotenv/config";
import { runSync } from "@/lib/sync";
import type { SourceId } from "@/lib/integrations/status";

const MIN = 60_000;
const SCHEDULE: [SourceId, number][] = [
  ["sports", 5 * MIN],
  ["youtube", 15 * MIN],
  ["tv", 60 * MIN],
  ["tmdb", 6 * 60 * MIN],
  ["availability", 12 * 60 * MIN],
];

async function tick(source: SourceId) {
  const r = (await runSync(source))[source];
  console.log(`[${new Date().toISOString()}] ${source}: ${r.health} (${r.items})${r.error ? ` — ${r.error}` : ""}`);
}

(async () => {
  console.log("Worker iniciado");
  for (const [source, every] of SCHEDULE) {
    await tick(source).catch((e) => console.error(source, e));
    setInterval(() => tick(source).catch((e) => console.error(source, e)), every);
  }
})();
