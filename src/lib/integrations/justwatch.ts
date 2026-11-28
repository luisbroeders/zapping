import "server-only";
import { env } from "@/lib/env";
import { cached } from "@/lib/cache";
import { fetchExternal, IntegrationError } from "./http";

/**
 * JustWatch Content Partner API — https://apis.justwatch.com/docs/api
 *
 * Requiere un partner token que JustWatch entrega al firmar el acuerdo
 * (data-partner@justwatch.com). Sin token esta integración queda deshabilitada
 * y la disponibilidad se toma de TMDB /watch/providers (datos de JustWatch,
 * sin deep links por plataforma).
 *
 * Ruta documentada:
 *   GET https://apis.justwatch.com/contentpartner/v2/content/offers/object_type/{movie|show}
 *       /id_type/{justwatch|tmdb|imdb}/id/{id}/locale/{es_AR}?token=…
 *
 * IMPORTANTE: el esquema exacto de la respuesta está en la referencia OpenAPI
 * del portal de partners (https://apis.justwatch.com/docs/api/reference/), que
 * se consulta con el token. `parseOffers` es el ÚNICO lugar que interpreta la
 * respuesta: validalo contra la referencia antes de activarlo en producción.
 * El parser es tolerante: si no reconoce la forma, devuelve [] y no rompe la sync.
 *
 * Atribución: los términos de JustWatch exigen enlazar a JustWatch donde se
 * muestren sus datos (ver footer de la landing).
 */
const ROOT = "https://apis.justwatch.com/contentpartner/v2/content";
const SOURCE = "justwatch";

export type JwObjectType = "movie" | "show";

export interface JwOffer {
  providerId: number;
  monetization: "FLATRATE" | "FREE" | "ADS" | "RENT" | "BUY";
  url: string | null;
}

export interface JwOffersResult {
  offers: JwOffer[];
  /** Ruta de la ficha del título en justwatch.com (campo documentado `full_path`). */
  fullPath: string | null;
}

function token() {
  const t = env().JUSTWATCH_PARTNER_TOKEN;
  if (!t) throw new IntegrationError(SOURCE, "CONFIG", "Falta JUSTWATCH_PARTNER_TOKEN");
  return t;
}

export async function offersByTmdbId(type: JwObjectType, tmdbId: number, locale = env().JUSTWATCH_LOCALE) {
  const path = `/offers/object_type/${type}/id_type/tmdb/id/${tmdbId}/locale/${locale}`;
  const { value } = await cached(`jw:${path}`, 12 * 3600, () =>
    fetchExternal<unknown>(`${ROOT}${path}?${new URLSearchParams({ token: token() })}`, { source: SOURCE }),
  );
  return parseOffers(value);
}

const MONETIZATION: Record<string, JwOffer["monetization"]> = {
  flatrate: "FLATRATE",
  free: "FREE",
  ads: "ADS",
  rent: "RENT",
  buy: "BUY",
};

/** Ver nota arriba: validar contra la referencia OpenAPI del portal de partners. */
export function parseOffers(raw: unknown): JwOffersResult {
  if (!raw || typeof raw !== "object") return { offers: [], fullPath: null };
  const obj = raw as Record<string, unknown>;
  const fullPath = typeof obj.full_path === "string" ? obj.full_path : null;
  const list = Array.isArray(obj.offers) ? obj.offers : Array.isArray(raw) ? (raw as unknown[]) : [];
  const offers: JwOffer[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const o = item as Record<string, unknown>;
    const providerId = Number(o.provider_id ?? o.package_id ?? NaN);
    const mt = String(o.monetization_type ?? "").toLowerCase();
    const urls = (o.urls ?? {}) as Record<string, unknown>;
    const url = typeof urls.standard_web === "string" ? urls.standard_web : typeof o.url === "string" ? o.url : null;
    if (!Number.isFinite(providerId) || !MONETIZATION[mt]) continue;
    offers.push({ providerId, monetization: MONETIZATION[mt], url });
  }
  return { offers, fullPath };
}
