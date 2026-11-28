import "server-only";
import { env } from "@/lib/env";
import { cached } from "@/lib/cache";
import { genresFromTmdbIds } from "@/lib/genres";
import { fetchExternal, IntegrationError } from "./http";

/**
 * TMDB API v3 — https://developer.themoviedb.org/reference
 *
 * Autenticación: preferimos el "API Read Access Token" (Bearer, TMDB_READ_ACCESS_TOKEN);
 * si no está, se usa la API key v3 como query param (TMDB_API_KEY).
 *
 * Atribución obligatoria (términos de TMDB): mostrar el logo/leyenda
 * "Este producto usa la API de TMDB pero no está avalado ni certificado por TMDB".
 * Los datos de "watch providers" de TMDB provienen de JustWatch y también
 * requieren atribución a JustWatch. Ambas leyendas están en el footer de la landing.
 */
const API = "https://api.themoviedb.org/3";
const IMG = "https://image.tmdb.org/t/p";
const SOURCE = "tmdb";

export type TmdbMediaType = "movie" | "tv";

function auth(): { headers: Record<string, string>; params: Record<string, string> } {
  const e = env();
  if (e.TMDB_READ_ACCESS_TOKEN) return { headers: { Authorization: `Bearer ${e.TMDB_READ_ACCESS_TOKEN}` }, params: {} };
  if (e.TMDB_API_KEY) return { headers: {}, params: { api_key: e.TMDB_API_KEY } };
  throw new IntegrationError(SOURCE, "CONFIG", "Falta TMDB_READ_ACCESS_TOKEN o TMDB_API_KEY");
}

async function api<T>(path: string, params: Record<string, string | undefined> = {}, ttl = 3600): Promise<T> {
  const a = auth();
  const clean = Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined)) as Record<string, string>;
  const query = { language: env().TMDB_LANGUAGE, ...clean };
  // La clave de caché nunca incluye credenciales.
  const cacheKey = `tmdb:${path}?${new URLSearchParams(query)}`;
  const { value } = await cached(cacheKey, ttl, () =>
    fetchExternal<T>(`${API}${path}?${new URLSearchParams({ ...query, ...a.params })}`, {
      source: SOURCE,
      headers: a.headers,
    }),
  );
  return value;
}

export const tmdbImage = (path: string | null | undefined, size: "w342" | "w500" | "w780" | "w185" = "w342") =>
  path ? `${IMG}/${size}${path}` : null;

// ── Tipos mínimos ──
export interface TmdbListItem {
  id: number;
  media_type?: "movie" | "tv" | "person";
  title?: string;
  name?: string;
  original_title?: string;
  original_name?: string;
  overview?: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
  genre_ids?: number[];
  original_language?: string;
  release_date?: string;
  first_air_date?: string;
  popularity?: number;
  vote_average?: number;
}
interface Paged<T> {
  page: number;
  results: T[];
  total_pages: number;
}
interface Episode {
  air_date: string | null;
  season_number: number;
  episode_number: number;
  name: string;
}
export interface TmdbTvDetails extends TmdbListItem {
  number_of_seasons?: number;
  last_episode_to_air?: Episode | null;
  next_episode_to_air?: Episode | null;
  genres?: { id: number; name: string }[];
  status?: string;
}
interface ProviderEntry {
  provider_id: number;
  provider_name: string;
  logo_path?: string;
}
export interface WatchProvidersResult {
  link?: string;
  flatrate?: ProviderEntry[];
  free?: ProviderEntry[];
  ads?: ProviderEntry[];
  rent?: ProviderEntry[];
  buy?: ProviderEntry[];
}

/** Título normalizado listo para guardar. */
export interface NormalizedTitle {
  tmdbId: number;
  type: "MOVIE" | "SERIES";
  title: string;
  originalTitle: string | null;
  year: number | null;
  genres: string[];
  overview: string | null;
  posterUrl: string | null;
  backdropUrl: string | null;
  originalLanguage: string | null;
  releaseDate: Date | null;
  popularity: number | null;
  voteAverage: number | null;
}

export function normalize(item: TmdbListItem, forcedType?: TmdbMediaType): NormalizedTitle | null {
  const mt = forcedType ?? item.media_type;
  if (mt !== "movie" && mt !== "tv") return null;
  const date = item.release_date || item.first_air_date || null;
  return {
    tmdbId: item.id,
    type: mt === "movie" ? "MOVIE" : "SERIES",
    title: item.title ?? item.name ?? "(sin título)",
    originalTitle: item.original_title ?? item.original_name ?? null,
    year: date ? Number(date.slice(0, 4)) : null,
    genres: genresFromTmdbIds(item.genre_ids ?? (item as TmdbTvDetails).genres?.map((g) => g.id)),
    overview: item.overview || null,
    posterUrl: tmdbImage(item.poster_path, "w342"),
    backdropUrl: tmdbImage(item.backdrop_path, "w780"),
    originalLanguage: item.original_language ?? null,
    releaseDate: date ? new Date(`${date}T12:00:00Z`) : null,
    popularity: item.popularity ?? null,
    voteAverage: item.vote_average ?? null,
  };
}

export async function trending(type: "all" | TmdbMediaType = "all", window: "day" | "week" = "day") {
  const res = await api<Paged<TmdbListItem>>(`/trending/${type}/${window}`, {}, 3 * 3600);
  return res.results;
}

/**
 * Discover filtrado por disponibilidad en la región y en mis plataformas.
 * `providerIds` son IDs de proveedor de TMDB separados por "|" (OR).
 */
export async function discover(
  type: TmdbMediaType,
  opts: { region: string; providerIds: number[]; sinceDate?: string; page?: number; sortBy?: string },
) {
  const params: Record<string, string | undefined> = {
    watch_region: opts.region,
    with_watch_providers: opts.providerIds.length ? opts.providerIds.join("|") : undefined,
    with_watch_monetization_types: "flatrate|free|ads",
    sort_by: opts.sortBy ?? "popularity.desc",
    page: String(opts.page ?? 1),
    include_adult: "false",
  };
  if (opts.sinceDate) {
    if (type === "movie") params["primary_release_date.gte"] = opts.sinceDate;
    else params["air_date.gte"] = opts.sinceDate;
  }
  const res = await api<Paged<TmdbListItem>>(`/discover/${type}`, params, 6 * 3600);
  return res.results;
}

export async function tvDetails(id: number) {
  return api<TmdbTvDetails>(`/tv/${id}`, {}, 3 * 3600);
}

export async function watchProviders(type: TmdbMediaType, id: number, region: string) {
  const res = await api<{ results: Record<string, WatchProvidersResult> }>(`/${type}/${id}/watch/providers`, {}, 12 * 3600);
  return res.results?.[region] ?? null;
}

/** Proveedores disponibles en una región: sirve para mapear nuestras plataformas a IDs de TMDB. */
export async function regionProviders(type: TmdbMediaType, region: string) {
  const res = await api<{ results: ProviderEntry[] }>(`/watch/providers/${type}`, { watch_region: region }, 7 * 86400);
  return res.results ?? [];
}

export async function searchMulti(query: string) {
  const res = await api<Paged<TmdbListItem>>(`/search/multi`, { query, include_adult: "false" }, 3600);
  return res.results.filter((r) => r.media_type === "movie" || r.media_type === "tv");
}
