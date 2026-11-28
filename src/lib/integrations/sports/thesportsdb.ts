import "server-only";
import { env } from "@/lib/env";
import { cached } from "@/lib/cache";
import { fetchExternal } from "../http";
import type { NormalizedSportEvent, SportsProvider } from "./types";
import type { SportEventStatus } from "@/db/schema";

/**
 * TheSportsDB v1 — https://www.thesportsdb.com/documentation
 *
 * - Base: https://www.thesportsdb.com/api/v1/json/{API_KEY}/
 * - Clave gratuita de prueba: "123" (limitada y compartida, ~30 req/min).
 *   Con clave propia (Patreon) se obtienen más resultados.
 * - Usamos eventsday.php?d=YYYY-MM-DD&s={Deporte}.
 * - `strTimestamp` viene en UTC sin sufijo "Z".
 * - Los livescores en tiempo real son de la API v2 (premium, header X-API-KEY):
 *   queda como mejora; mientras tanto el estado se infiere de strStatus y del horario.
 *
 * Atribución: TheSportsDB pide atribución; está en el footer.
 */
const SOURCE = "sports";

interface TsdbEvent {
  idEvent: string;
  strEvent: string | null;
  strSport: string | null;
  idLeague: string | null;
  strLeague: string | null;
  strHomeTeam: string | null;
  strAwayTeam: string | null;
  idHomeTeam: string | null;
  idAwayTeam: string | null;
  intHomeScore: string | null;
  intAwayScore: string | null;
  strTimestamp: string | null;
  dateEvent: string | null;
  strTime: string | null;
  strVenue: string | null;
  strStatus: string | null;
  strPostponed: string | null;
  strThumb: string | null;
  strDescriptionEN: string | null;
}

const LIVE_CODES = new Set(["1H", "HT", "2H", "ET", "BT", "P", "LIVE", "INT", "Q1", "Q2", "Q3", "Q4", "OT"]);
const FINISHED_CODES = new Set(["FT", "AET", "PEN", "AOT", "AP", "MATCH FINISHED", "FINISHED"]);

export function mapStatus(e: Pick<TsdbEvent, "strStatus" | "strPostponed">, startsAt: Date, now = new Date()): SportEventStatus {
  const s = (e.strStatus ?? "").trim().toUpperCase();
  if (e.strPostponed === "yes" || s === "PST" || s === "POSTPONED") return "POSTPONED";
  if (s === "CANC" || s === "CANCELLED" || s === "ABD") return "CANCELLED";
  if (FINISHED_CODES.has(s)) return "FINISHED";
  if (LIVE_CODES.has(s)) return "LIVE";
  // Sin estado explícito: inferir por horario (ventana típica de 2 h 15 min)
  const diffMin = (now.getTime() - startsAt.getTime()) / 60_000;
  if (diffMin >= 0 && diffMin < 135 && (s === "" || s === "NS" || s === "NOT STARTED")) return "LIVE";
  if (diffMin >= 135 && (s === "" || s === "NS")) return "FINISHED";
  return "SCHEDULED";
}

function parseTimestamp(e: TsdbEvent): Date | null {
  if (e.strTimestamp) {
    const iso = /Z|[+-]\d\d:?\d\d$/.test(e.strTimestamp) ? e.strTimestamp : `${e.strTimestamp}Z`;
    const d = new Date(iso);
    if (!Number.isNaN(d.getTime())) return d;
  }
  if (e.dateEvent) {
    const d = new Date(`${e.dateEvent}T${e.strTime ?? "00:00:00"}Z`);
    if (!Number.isNaN(d.getTime())) return d;
  }
  return null;
}

const num = (v: string | null) => (v === null || v === "" ? null : Number.isFinite(Number(v)) ? Number(v) : null);

export const theSportsDb: SportsProvider = {
  id: "thesportsdb",
  label: "TheSportsDB",
  async fetchDay(dateKey, sports) {
    const apiKey = env().THESPORTSDB_API_KEY || "123";
    const out: NormalizedSportEvent[] = [];
    for (const sport of sports) {
      if (!sport.externalName) continue;
      const url = `https://www.thesportsdb.com/api/v1/json/${encodeURIComponent(apiKey)}/eventsday.php?${new URLSearchParams({
        d: dateKey,
        s: sport.externalName,
      })}`;
      // TTL corto: el estado de los partidos cambia durante el día.
      const { value } = await cached(`tsdb:day:${dateKey}:${sport.externalName}`, 5 * 60, () =>
        fetchExternal<{ events: TsdbEvent[] | null }>(url, { source: SOURCE }),
      );
      for (const e of value.events ?? []) {
        const startsAt = parseTimestamp(e);
        if (!startsAt) continue;
        out.push({
          source: "THESPORTSDB",
          externalId: e.idEvent,
          sportSlug: sport.slug,
          competition: e.strLeague ?? "Sin competencia",
          competitionExternalId: e.idLeague,
          title: e.strEvent ?? [e.strHomeTeam, e.strAwayTeam].filter(Boolean).join(" vs "),
          homeName: e.strHomeTeam,
          awayName: e.strAwayTeam,
          homeExternalId: e.idHomeTeam,
          awayExternalId: e.idAwayTeam,
          startsAt,
          status: mapStatus(e, startsAt),
          statusDetail: e.strStatus,
          scoreHome: num(e.intHomeScore),
          scoreAway: num(e.intAwayScore),
          venue: e.strVenue,
          broadcasters: [],
          imageUrl: e.strThumb,
          description: e.strDescriptionEN,
        });
      }
    }
    return out;
  },
};
