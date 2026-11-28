import "server-only";
import { env } from "@/lib/env";
import { parseIsoDuration } from "@/lib/time";
import { cached } from "@/lib/cache";
import { fetchExternal, IntegrationError } from "./http";

/**
 * YouTube Data API v3 — https://developers.google.com/youtube/v3/docs
 *
 * Estrategia de cuota (10.000 unidades/día por defecto):
 *  - channels.list (1 unidad): resolver canal y playlist de "uploads".
 *  - playlistItems.list (1 unidad): últimos videos del canal.
 *  - videos.list (1 unidad, hasta 50 IDs): duración y liveStreamingDetails
 *    (lives activos y transmisiones programadas aparecen en uploads).
 *  - search.list con eventType=live cuesta 100 unidades: desactivado por defecto
 *    (YOUTUBE_SEARCH_LIVE=true para habilitarlo).
 *
 * Datos públicos → alcanza con API key. OAuth 2.0 solo hace falta para leer
 * datos privados del usuario (p. ej. importar sus suscripciones con
 * subscriptions.list?mine=true); queda planificado como iteración futura.
 *
 * Sin API key se usa el feed RSS público del canal como alternativa
 * (últimos 15 videos, sin datos de lives).
 */
const API = "https://www.googleapis.com/youtube/v3";
const SOURCE = "youtube";

function key() {
  const k = env().YOUTUBE_API_KEY;
  if (!k) throw new IntegrationError(SOURCE, "CONFIG", "Falta YOUTUBE_API_KEY");
  return k;
}

async function api<T>(path: string, params: Record<string, string>): Promise<T> {
  const qs = new URLSearchParams({ ...params, key: key() });
  return fetchExternal<T>(`${API}/${path}?${qs}`, { source: SOURCE });
}

// ── Tipos mínimos de la respuesta (solo los campos que usamos) ──
interface Thumbs {
  default?: { url: string };
  medium?: { url: string };
  high?: { url: string };
  maxres?: { url: string };
}
interface ChannelsResponse {
  items?: {
    id: string;
    snippet: { title: string; customUrl?: string; thumbnails: Thumbs };
    contentDetails: { relatedPlaylists: { uploads: string } };
  }[];
}
interface PlaylistItemsResponse {
  items?: { contentDetails: { videoId: string; videoPublishedAt?: string } }[];
}
interface VideosResponse {
  items?: {
    id: string;
    snippet: {
      title: string;
      description: string;
      publishedAt: string;
      channelId: string;
      thumbnails: Thumbs;
      liveBroadcastContent: "none" | "live" | "upcoming";
    };
    contentDetails?: { duration?: string };
    liveStreamingDetails?: {
      scheduledStartTime?: string;
      actualStartTime?: string;
      actualEndTime?: string;
      concurrentViewers?: string;
    };
  }[];
}
interface SearchResponse {
  items?: { id: { videoId?: string } }[];
}

export interface YtChannelInfo {
  channelId: string;
  title: string;
  handle: string | null;
  thumbnailUrl: string | null;
  uploadsPlaylistId: string;
}

export interface YtVideo {
  videoId: string;
  channelId: string;
  title: string;
  description: string;
  thumbnailUrl: string | null;
  publishedAt: Date;
  durationSec: number | null;
  liveStatus: "NONE" | "LIVE" | "UPCOMING" | "COMPLETED";
  scheduledStart: Date | null;
  actualStart: Date | null;
  actualEnd: Date | null;
  concurrentViewers: number | null;
}

const bestThumb = (t?: Thumbs) => t?.maxres?.url ?? t?.high?.url ?? t?.medium?.url ?? t?.default?.url ?? null;

/**
 * Resuelve un canal a partir de lo que pegue el usuario:
 * ID "UC…", "@handle" o URL de youtube.com/channel/… o youtube.com/@…
 */
export async function resolveChannel(input: string): Promise<YtChannelInfo> {
  const raw = input.trim();
  let params: Record<string, string>;
  const idMatch = /(UC[\w-]{22})/.exec(raw);
  const handleMatch = /@([\w.-]{3,})/.exec(raw);
  if (idMatch) params = { id: idMatch[1] };
  else if (handleMatch) params = { forHandle: `@${handleMatch[1]}` };
  else throw new IntegrationError(SOURCE, "PARSE", "Ingresá un ID de canal (UC…) o un @handle");

  const res = await api<ChannelsResponse>("channels", { part: "snippet,contentDetails", ...params });
  const ch = res.items?.[0];
  if (!ch) throw new IntegrationError(SOURCE, "NOT_FOUND", `No se encontró el canal "${raw}"`);
  return {
    channelId: ch.id,
    title: ch.snippet.title,
    handle: ch.snippet.customUrl ?? null,
    thumbnailUrl: bestThumb(ch.snippet.thumbnails),
    uploadsPlaylistId: ch.contentDetails.relatedPlaylists.uploads,
  };
}

/** Últimos videos de un canal, con detalles de duración y estado de transmisión. */
export async function latestVideos(uploadsPlaylistId: string, max = 10): Promise<YtVideo[]> {
  const { value: ids } = await cached(`yt:pl:${uploadsPlaylistId}:${max}`, 10 * 60, async () => {
    const res = await api<PlaylistItemsResponse>("playlistItems", {
      part: "contentDetails",
      playlistId: uploadsPlaylistId,
      maxResults: String(Math.min(max, 50)),
    });
    return (res.items ?? []).map((i) => i.contentDetails.videoId);
  });
  return videoDetails(ids);
}

export async function videoDetails(ids: string[]): Promise<YtVideo[]> {
  if (!ids.length) return [];
  const out: YtVideo[] = [];
  for (let i = 0; i < ids.length; i += 50) {
    const chunk = ids.slice(i, i + 50);
    const res = await api<VideosResponse>("videos", {
      part: "snippet,contentDetails,liveStreamingDetails",
      id: chunk.join(","),
      maxResults: "50",
    });
    for (const v of res.items ?? []) {
      const live = v.liveStreamingDetails;
      const lbc = v.snippet.liveBroadcastContent;
      out.push({
        videoId: v.id,
        channelId: v.snippet.channelId,
        title: v.snippet.title,
        description: v.snippet.description,
        thumbnailUrl: bestThumb(v.snippet.thumbnails),
        publishedAt: new Date(v.snippet.publishedAt),
        durationSec: parseIsoDuration(v.contentDetails?.duration),
        liveStatus: lbc === "live" ? "LIVE" : lbc === "upcoming" ? "UPCOMING" : live?.actualEndTime ? "COMPLETED" : "NONE",
        scheduledStart: live?.scheduledStartTime ? new Date(live.scheduledStartTime) : null,
        actualStart: live?.actualStartTime ? new Date(live.actualStartTime) : null,
        actualEnd: live?.actualEndTime ? new Date(live.actualEndTime) : null,
        concurrentViewers: live?.concurrentViewers ? Number(live.concurrentViewers) : null,
      });
    }
  }
  return out;
}

/** Lives activos de un canal vía search.list (100 unidades). Solo si YOUTUBE_SEARCH_LIVE=true. */
export async function liveNow(channelId: string): Promise<YtVideo[]> {
  const res = await api<SearchResponse>("search", {
    part: "id",
    channelId,
    eventType: "live",
    type: "video",
    maxResults: "5",
  });
  const ids = (res.items ?? []).map((i) => i.id.videoId).filter((x): x is string => Boolean(x));
  return videoDetails(ids);
}

// ── Alternativa sin API key: feed RSS/Atom público ──

const RSS = "https://www.youtube.com/feeds/videos.xml?channel_id=";

function tag(xml: string, name: string) {
  const m = new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`).exec(xml);
  return m ? decodeXml(m[1].trim()) : null;
}
function attr(xml: string, name: string, attribute: string) {
  const m = new RegExp(`<${name}[^>]*\\s${attribute}="([^"]*)"`).exec(xml);
  return m ? decodeXml(m[1]) : null;
}
function decodeXml(s: string) {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&");
}

export async function rssVideos(channelId: string): Promise<{ channelTitle: string | null; videos: YtVideo[] }> {
  const xml = await fetchExternal<string>(RSS + encodeURIComponent(channelId), { source: "youtube_rss", as: "text" });
  const channelTitle = tag(xml.split("<entry>")[0] ?? "", "title");
  const entries = xml.split("<entry>").slice(1);
  const videos = entries.map((e): YtVideo => {
    const videoId = tag(e, "yt:videoId") ?? "";
    return {
      videoId,
      channelId,
      title: tag(e, "title") ?? "(sin título)",
      description: tag(e, "media:description") ?? "",
      thumbnailUrl: attr(e, "media:thumbnail", "url"),
      publishedAt: new Date(tag(e, "published") ?? Date.now()),
      durationSec: null,
      liveStatus: "NONE",
      scheduledStart: null,
      actualStart: null,
      actualEnd: null,
      concurrentViewers: null,
    };
  });
  return { channelTitle, videos: videos.filter((v) => v.videoId) };
}
