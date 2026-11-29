import { IntegrationError } from "../http";
import { estimatedEnd, statusBySchedule } from "./schedule";
import type { NormalizedSportEvent, ProviderChannel } from "./types";

/**
 * Parser de la agenda deportiva de Olé (https://www.ole.com.ar/agenda-deportiva).
 *
 * La página es Next.js y los eventos vienen en el HTML, dentro de
 * <script id="__NEXT_DATA__">, en props.pageProps.matchConfig.content.
 * (El JSON público /wg-agenda-deportiva/json/agenda.json no trae eventos.)
 *
 * Forma relevante de cada ítem (los que tienen datos de Opta traen además related.mams):
 *   { _id, type: "event", title, startDate (ISO UTC),
 *     sections: [{ name: "Eventos Argentina - Fútbol", url: "eventos-argentina/futbol" }],
 *     tagsEvent: { _id, name: "Serie A" },
 *     tagsChannel: [{ slug: "disney-premium", name: "Disney + Premium" }],
 *     related: { mams: [{ value: { teams: { home: { _id, name }, away: { _id, name } } } }] } }
 *
 * Sin dependencias de red ni de base: se testea con un fixture.
 */

export const OLE_SOURCE = "OLE" as const;

interface OleTag {
  _id?: string | number;
  name?: string;
  slug?: string;
}
interface OleTeam {
  _id?: string | number;
  name?: string;
}
interface OleItem {
  _id?: string;
  type?: string;
  title?: string;
  eventTitle?: string;
  startDate?: string;
  sections?: { name?: string; url?: string }[];
  tagsEvent?: OleTag | null;
  tagsChannel?: OleTag[] | null;
  related?: { mams?: { value?: { sport?: string; teams?: { home?: OleTeam; away?: OleTeam } } }[] } | unknown[];
}

const clean = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim();
const idOf = (v: string | number | undefined) => (v === undefined || v === null || v === "" ? null : String(v));

/** Extrae el JSON de __NEXT_DATA__ del HTML de la página. */
export function extractNextData(html: string): unknown {
  const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) throw new IntegrationError(OLE_SOURCE, "PARSE", "La página de la agenda no trae __NEXT_DATA__ (¿cambió el formato?)");
  try {
    return JSON.parse(m[1]);
  } catch (err) {
    throw new IntegrationError(OLE_SOURCE, "PARSE", `__NEXT_DATA__ inválido: ${(err as Error).message}`);
  }
}

/** "eventos-argentina/futbol" → "futbol"; "Eventos Argentina - Fútbol" → "Fútbol". */
function sportFromSection(section: { name?: string; url?: string } | undefined) {
  const slug = clean(section?.url).split("/").filter(Boolean).at(-1) ?? "";
  const name = clean(section?.name).split(" - ").at(-1) ?? "";
  return { slug: slug.toLowerCase(), name };
}

function splitTitle(title: string): [string, string] | null {
  const parts = title.split(/\s+vs\.?\s+/i);
  return parts.length === 2 && parts[0] && parts[1] ? [clean(parts[0]), clean(parts[1])] : null;
}

function parseChannels(tags: OleTag[] | null | undefined): ProviderChannel[] {
  const seen = new Set<string>();
  const out: ProviderChannel[] = [];
  for (const t of tags ?? []) {
    const slug = clean(t.slug);
    const name = clean(t.name);
    if (!slug || !name || seen.has(slug)) continue;
    seen.add(slug);
    out.push({ slug, name });
  }
  return out;
}

/** Convierte un ítem de la agenda en un evento normalizado, o null si le faltan datos básicos. */
export function parseOleItem(item: OleItem, now: Date): NormalizedSportEvent | null {
  if (item.type && item.type !== "event") return null;
  const externalId = clean(item._id);
  const title = clean(item.eventTitle || item.title);
  const startsAt = item.startDate ? new Date(item.startDate) : null;
  if (!externalId || !title || !startsAt || Number.isNaN(startsAt.getTime())) return null;

  const mams = Array.isArray(item.related) ? undefined : item.related?.mams?.[0]?.value;
  const sport = sportFromSection(item.sections?.[0]);
  const sportSlug = sport.slug || "otros";
  const sportName = sport.name || clean(mams?.sport) || "Otros";

  const home = mams?.teams?.home;
  const away = mams?.teams?.away;
  const fromTitle = splitTitle(title);
  const homeName = clean(home?.name) || fromTitle?.[0] || null;
  const awayName = clean(away?.name) || fromTitle?.[1] || null;

  const endsAt = estimatedEnd(startsAt, sportSlug);
  return {
    source: OLE_SOURCE,
    externalId,
    sportSlug,
    sportName,
    competition: clean(item.tagsEvent?.name) || sportName,
    competitionExternalId: idOf(item.tagsEvent?._id),
    title,
    homeName,
    awayName,
    homeExternalId: idOf(home?._id),
    awayExternalId: idOf(away?._id),
    startsAt,
    endsAt,
    status: statusBySchedule(startsAt, endsAt, now),
    statusDetail: null,
    scoreHome: null,
    scoreAway: null,
    venue: null,
    channels: parseChannels(item.tagsChannel),
    imageUrl: null,
    description: null,
  };
}

/** Parsea el HTML completo de la agenda. Los ítems mal formados se saltean. */
export function parseOleAgenda(html: string, now: Date = new Date()): NormalizedSportEvent[] {
  const data = extractNextData(html) as { props?: { pageProps?: { matchConfig?: { content?: unknown } } } };
  const content = data?.props?.pageProps?.matchConfig?.content;
  if (!Array.isArray(content)) {
    throw new IntegrationError(OLE_SOURCE, "PARSE", "No se encontró matchConfig.content en la agenda (¿cambió el formato?)");
  }
  const seen = new Set<string>();
  const events: NormalizedSportEvent[] = [];
  for (const raw of content) {
    if (!raw || typeof raw !== "object") continue;
    const ev = parseOleItem(raw as OleItem, now);
    if (!ev || seen.has(ev.externalId)) continue;
    seen.add(ev.externalId);
    events.push(ev);
  }
  return events;
}
