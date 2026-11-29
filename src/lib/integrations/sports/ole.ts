import "server-only";
import { cached } from "@/lib/cache";
import { fetchExternal } from "../http";
import { OLE_SOURCE, parseOleAgenda } from "./ole-parser";
import { statusBySchedule } from "./schedule";
import type { NormalizedSportEvent, SportsProvider } from "./types";

/**
 * Proveedor deportivo basado en la agenda de Olé.
 *
 * - Una sola consulta: la página no acepta fecha ni deporte como parámetro y
 *   devuelve hasta 50 eventos desde hoy. Como la sync guarda todo lo que llega,
 *   los días siguientes se completan a medida que entran en esa ventana.
 * - robots.txt permite /agenda-deportiva (bloquea /_next/ y /api/, que no se usan).
 * - Caché de 1 h con stale-if-error (src/lib/cache.ts).
 * - Olé corta conexiones sin User-Agent de cliente; se manda uno genérico propio.
 */
const AGENDA_URL = "https://www.ole.com.ar/agenda-deportiva";
const CACHE_KEY = "ole:agenda:v1";
const TTL_SECONDS = 60 * 60;

/** Forma serializada en api_cache (las fechas viajan como ISO). */
type CachedEvent = Omit<NormalizedSportEvent, "startsAt" | "endsAt"> & { startsAt: string; endsAt: string | null };

export const ole: SportsProvider = {
  id: "ole",
  label: "Olé (agenda deportiva)",
  source: OLE_SOURCE,
  async fetchEvents() {
    const res = await cached<CachedEvent[]>(CACHE_KEY, TTL_SECONDS, async () => {
      const html = await fetchExternal<string>(AGENDA_URL, {
        source: OLE_SOURCE,
        as: "text",
        timeoutMs: 15_000,
        headers: { "User-Agent": "Zapping/0.1 (agenda personal)", Accept: "text/html" },
      });
      return parseOleAgenda(html).map((e) => ({ ...e, startsAt: e.startsAt.toISOString(), endsAt: e.endsAt?.toISOString() ?? null }));
    });
    const now = new Date();
    const events = res.value.map((e): NormalizedSportEvent => {
      const startsAt = new Date(e.startsAt);
      const endsAt = e.endsAt ? new Date(e.endsAt) : null;
      // El estado se recalcula: el valor en caché puede tener hasta una hora.
      return { ...e, startsAt, endsAt, status: endsAt ? statusBySchedule(startsAt, endsAt, now) : e.status };
    });
    return { events, stale: res.stale };
  },
};
