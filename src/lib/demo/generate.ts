import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  availabilities,
  listItems,
  platforms,
  sportEvents,
  sports,
  titles,
  tvChannels,
  tvPrograms,
  youtubeChannels,
  youtubeVideos,
} from "@/db/schema";
import { dateKey, zonedTimeToUtc, DEFAULT_TZ } from "@/lib/time";

/**
 * Datos de ejemplo. Se usan mientras una integración no está configurada
 * (DEMO_MODE=true). Todos se guardan con source = DEMO y la UI los marca
 * con la etiqueta "Ejemplo". Los horarios se generan relativos a "ahora",
 * por eso se regeneran en cada sync.
 *
 * Los títulos, canales de YouTube y programas son ficticios a propósito,
 * para no presentar como reales datos que no lo son.
 */

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

async function platformIds() {
  const rows = await db.select({ id: platforms.id, slug: platforms.slug }).from(platforms);
  return Object.fromEntries(rows.map((r) => [r.slug, r.id])) as Record<string, string>;
}

async function sportIds() {
  const rows = await db.select({ id: sports.id, slug: sports.slug }).from(sports);
  return Object.fromEntries(rows.map((r) => [r.slug, r.id])) as Record<string, string>;
}

// ───────────────────────── Deportes ─────────────────────────

export async function generateDemoSports(now = new Date()) {
  const p = await platformIds();
  const s = await sportIds();
  const ev = (
    key: string,
    sport: string,
    competition: string,
    home: string | null,
    away: string | null,
    title: string,
    startOffsetMin: number,
    status: "SCHEDULED" | "LIVE" | "FINISHED",
    platform: string,
    extra: Partial<typeof sportEvents.$inferInsert> = {},
  ): typeof sportEvents.$inferInsert => ({
    source: "DEMO",
    externalId: `demo-${key}`,
    sportId: s[sport],
    competition,
    title,
    homeName: home,
    awayName: away,
    startsAt: new Date(now.getTime() + startOffsetMin * MIN),
    status,
    platformId: p[platform] ?? null,
    broadcasters: [],
    ...extra,
  });

  const rows = [
    ev("lpf-1", "futbol", "Argentinian Primera Division", "River Plate", "Racing Club", "River Plate vs Racing Club", -52, "LIVE", "espn", {
      scoreHome: 1, scoreAway: 0, statusDetail: "1T 47'", venue: "Estadio Monumental",
      description: "Fecha de la Liga Profesional. Partido clave en la pelea por los puestos de copa.",
    }),
    ev("davis-1", "tenis", "Copa Davis — Finales", "Argentina", "España", "Argentina vs España — Serie", -25, "LIVE", "dsports", {
      statusDetail: "2.º set", description: "Serie de Finales de Copa Davis. Singles en juego.",
    }),
    ev("f1-fp2", "automovilismo", "Formula 1", null, null, "Fórmula 1 — Práctica libre 2", 95, "SCHEDULED", "f1-tv", {
      description: "Segunda práctica libre del fin de semana de carrera.",
    }),
    ev("lpf-2", "futbol", "Argentinian Primera Division", "Boca Juniors", "Estudiantes", "Boca Juniors vs Estudiantes", 170, "SCHEDULED", "espn", {
      venue: "La Bombonera", description: "Boca recibe a Estudiantes por la Liga Profesional.",
    }),
    ev("nba-1", "basquet", "NBA", "Los Angeles Lakers", "Boston Celtics", "Lakers vs Celtics", 230, "SCHEDULED", "nba-league-pass", {
      venue: "Crypto.com Arena", description: "Clásico de la NBA en temporada regular.",
    }),
    ev("epl-1", "futbol", "English Premier League", "Arsenal", "Chelsea", "Arsenal vs Chelsea", -300, "FINISHED", "espn", {
      scoreHome: 2, scoreAway: 1, statusDetail: "FT", description: "Derbi londinense de la Premier League.",
    }),
    ev("ucl-1", "futbol", "UEFA Champions League", "Real Madrid", "Manchester City", "Real Madrid vs Manchester City", 20 * 60, "SCHEDULED", "espn", {
      description: "Fase de liga de la Champions League.",
    }),
  ];

  await db.delete(sportEvents).where(eq(sportEvents.source, "DEMO"));
  await db.insert(sportEvents).values(rows);
  return rows.length;
}

// ───────────────────────── YouTube ─────────────────────────

const DEMO_CHANNELS = [
  { channelId: "demo-charlas-codigo", title: "Charlas de Código (ejemplo)", category: "tecnología", priority: 10 },
  { channelId: "demo-futbol-tactico", title: "Fútbol Táctico AR (ejemplo)", category: "fútbol", priority: 20 },
  { channelId: "demo-ciencia-breve", title: "Ciencia Breve (ejemplo)", category: "ciencia", priority: 30 },
  { channelId: "demo-cocina-15", title: "Cocina en 15 (ejemplo)", category: "cocina", priority: 40 },
];

const DEMO_VIDEOS: {
  ch: string;
  title: string;
  desc: string;
  agoMin: number;
  dur?: number;
  live?: "LIVE" | "UPCOMING";
  inMin?: number;
}[] = [
  { ch: "demo-futbol-tactico", title: "EN VIVO: previa y análisis de River vs Racing", desc: "Charlamos la previa, formaciones y claves del partido.", agoMin: 70, live: "LIVE" },
  { ch: "demo-charlas-codigo", title: "Arquitectura de microservicios: errores que todos cometemos", desc: "Patrones, antipatrones y casos reales.", agoMin: 180, dur: 1874 },
  { ch: "demo-ciencia-breve", title: "¿Por qué el cielo de noche no es completamente negro?", desc: "La paradoja de Olbers explicada en 10 minutos.", agoMin: 420, dur: 642 },
  { ch: "demo-cocina-15", title: "Empanadas tucumanas en 15 minutos (versión rápida)", desc: "Masa casera exprés y relleno cortado a cuchillo.", agoMin: 900, dur: 905 },
  { ch: "demo-charlas-codigo", title: "Stream: armamos una API con Next.js en vivo", desc: "Transmisión programada con preguntas del chat.", agoMin: 600, live: "UPCOMING", inMin: 150 },
  { ch: "demo-futbol-tactico", title: "Cómo presiona el campeón: análisis de la última fecha", desc: "Bloques, gatillos de presión y salida limpia.", agoMin: 1500, dur: 1322 },
  { ch: "demo-ciencia-breve", title: "Lo que aprendimos de la última misión a la Luna", desc: "Resumen de resultados científicos.", agoMin: 2900, dur: 780 },
  { ch: "demo-cocina-15", title: "Salsa criolla perfecta para el asado", desc: "Proporciones, cortes y el truco del vinagre.", agoMin: 4300, dur: 412 },
];

export async function generateDemoYouTube(userId: string, now = new Date()) {
  // Si el usuario ya cargó canales reales, no agregamos canales demo.
  const real = await db
    .select({ id: youtubeChannels.id })
    .from(youtubeChannels)
    .where(and(eq(youtubeChannels.userId, userId), eq(youtubeChannels.isDemo, false)));
  const existingDemo = await db.select().from(youtubeChannels).where(eq(youtubeChannels.isDemo, true));
  if (real.length > 0 && existingDemo.length === 0) return 0;

  const chMap: Record<string, string> = {};
  for (const c of DEMO_CHANNELS) {
    const [row] = await db
      .insert(youtubeChannels)
      .values({ userId, channelId: c.channelId, title: c.title, category: c.category, priority: c.priority, isDemo: true })
      .onConflictDoUpdate({ target: [youtubeChannels.userId, youtubeChannels.channelId], set: { title: c.title } })
      .returning({ id: youtubeChannels.id });
    chMap[c.channelId] = row.id;
  }
  await db.delete(youtubeVideos).where(eq(youtubeVideos.source, "DEMO"));
  const rows = DEMO_VIDEOS.map((v, i) => ({
    id: `demo-video-${i + 1}`,
    channelRefId: chMap[v.ch],
    title: v.title,
    description: v.desc,
    publishedAt: new Date(now.getTime() - v.agoMin * MIN),
    durationSec: v.dur ?? null,
    liveStatus: v.live ?? ("NONE" as const),
    scheduledStart: v.live === "UPCOMING" && v.inMin ? new Date(now.getTime() + v.inMin * MIN) : null,
    actualStart: v.live === "LIVE" ? new Date(now.getTime() - 35 * MIN) : null,
    concurrentViewers: v.live === "LIVE" ? 3120 : null,
    source: "DEMO" as const,
  }));
  await db.insert(youtubeVideos).values(rows);
  return rows.length;
}

// ───────────────────────── Películas y series ─────────────────────────

const DEMO_TITLES: {
  key: string;
  type: "MOVIE" | "SERIES";
  title: string;
  year: number;
  genres: string[];
  overview: string;
  platform: string;
  lang: string;
  releaseDaysAgo: number;
  trending?: boolean;
  popularity: number;
  lastEp?: { daysAgo: number; label: string };
  nextEp?: { inDays: number; label: string };
  follow?: boolean;
}[] = [
  { key: "rio-abajo", type: "SERIES", title: "Río Abajo", year: 2026, genres: ["suspenso", "drama"], overview: "Una fiscal de Rosario reabre un caso de desapariciones en las islas del Paraná.", platform: "netflix", lang: "es", releaseDaysAgo: 21, popularity: 88, lastEp: { daysAgo: 1, label: "T1 E6" }, nextEp: { inDays: 6, label: "T1 E7" }, follow: true, trending: true },
  { key: "orbita-baja", type: "SERIES", title: "Órbita Baja", year: 2026, genres: ["ciencia_ficcion", "drama"], overview: "La tripulación de una estación privada queda aislada tras un apagón de comunicaciones.", platform: "disney-plus", lang: "en", releaseDaysAgo: 2, popularity: 92, lastEp: { daysAgo: 2, label: "T2 E1" }, follow: true, trending: true },
  { key: "oficina-cristal", type: "SERIES", title: "La Oficina de Cristal", year: 2025, genres: ["comedia"], overview: "Una startup porteña intenta sobrevivir a su propio éxito.", platform: "hbo-max", lang: "es", releaseDaysAgo: 140, popularity: 61, lastEp: { daysAgo: 0, label: "T2 E4" }, follow: true },
  { key: "frontera-sur", type: "SERIES", title: "Frontera Sur", year: 2026, genres: ["crimen", "drama"], overview: "Dos gendarmes investigan una red de contrabando en la triple frontera.", platform: "prime-video", lang: "es", releaseDaysAgo: 9, popularity: 74 },
  { key: "herederos", type: "SERIES", title: "Los Herederos del Viento", year: 2025, genres: ["drama", "historia"], overview: "Saga familiar en una estancia patagónica a lo largo de tres generaciones.", platform: "netflix", lang: "es", releaseDaysAgo: 300, popularity: 55 },
  { key: "ultima-llamada", type: "MOVIE", title: "Última Llamada", year: 2026, genres: ["suspenso"], overview: "Un controlador aéreo recibe una llamada que lo obliga a desviar un vuelo.", platform: "netflix", lang: "en", releaseDaysAgo: 4, popularity: 95, trending: true },
  { key: "neon-austral", type: "MOVIE", title: "Neón Austral", year: 2026, genres: ["ciencia_ficcion", "accion"], overview: "En una Ushuaia futurista, una mensajera transporta un recuerdo robado.", platform: "hbo-max", lang: "es", releaseDaysAgo: 12, popularity: 81 },
  { key: "faro-invierno", type: "MOVIE", title: "El Faro de Invierno", year: 2025, genres: ["drama", "misterio"], overview: "Una fotógrafa pasa el invierno sola en un faro y empieza a recibir cartas.", platform: "prime-video", lang: "es", releaseDaysAgo: 60, popularity: 58 },
  { key: "montana-adentro", type: "MOVIE", title: "Montaña Adentro", year: 2026, genres: ["documental"], overview: "Crónica de la primera travesía invernal completa de la cordillera de Mendoza.", platform: "disney-plus", lang: "es", releaseDaysAgo: 6, popularity: 47 },
  { key: "cuatro-estaciones", type: "MOVIE", title: "Cuatro Estaciones en Rosario", year: 2025, genres: ["romance", "comedia"], overview: "Una pareja se reencuentra cada estación durante un año.", platform: "netflix", lang: "es", releaseDaysAgo: 200, popularity: 52 },
  { key: "pequenos-gigantes", type: "MOVIE", title: "Pequeños Gigantes", year: 2026, genres: ["animacion", "familia"], overview: "Un grupo de hormigas intenta salvar su huerta urbana.", platform: "disney-plus", lang: "en", releaseDaysAgo: 30, popularity: 69 },
  { key: "noche-ciervo", type: "MOVIE", title: "La Noche del Ciervo", year: 2026, genres: ["terror"], overview: "Una cabaña aislada, una tormenta y algo que ronda el bosque.", platform: "prime-video", lang: "en", releaseDaysAgo: 3, popularity: 77 },
];

export async function generateDemoTitles(userId: string, region: string, now = new Date()) {
  const p = await platformIds();
  const demoIds = (await db.select({ id: titles.id }).from(titles).where(eq(titles.source, "DEMO"))).map((r) => r.id);
  if (demoIds.length) await db.delete(titles).where(inArray(titles.id, demoIds));

  let n = 0;
  for (const t of DEMO_TITLES) {
    const releaseDate = new Date(now.getTime() - t.releaseDaysAgo * DAY);
    const [row] = await db
      .insert(titles)
      .values({
        source: "DEMO",
        type: t.type,
        title: t.title,
        year: t.year,
        genres: t.genres,
        overview: t.overview,
        originalLanguage: t.lang,
        releaseDate,
        popularity: t.popularity,
        isTrending: Boolean(t.trending),
        lastEpisodeAirDate: t.lastEp ? new Date(now.getTime() - t.lastEp.daysAgo * DAY) : null,
        lastEpisodeLabel: t.lastEp?.label ?? null,
        nextEpisodeAirDate: t.nextEp ? new Date(now.getTime() + t.nextEp.inDays * DAY) : null,
        nextEpisodeLabel: t.nextEp?.label ?? null,
        latestSeason: t.lastEp ? Number(t.lastEp.label.match(/T(\d+)/)?.[1] ?? 1) : null,
      })
      .returning({ id: titles.id });
    if (p[t.platform]) {
      await db.insert(availabilities).values({
        titleId: row.id,
        platformId: p[t.platform],
        region,
        offerType: "FLATRATE",
        source: "DEMO",
        availableSince: releaseDate,
      });
    }
    if (t.follow) {
      await db.insert(listItems).values({ userId, titleId: row.id, kind: "FOLLOWING" }).onConflictDoNothing();
    }
    n++;
  }
  return n;
}

// ───────────────────────── Grilla de TV ─────────────────────────

const GRIDS: Record<string, [string, string, string][]> = {
  aire: [
    ["06:00", "Primera mañana", "Noticias"],
    ["09:00", "Magazine matinal", "Magazine"],
    ["12:00", "Noticiero del mediodía", "Noticias"],
    ["14:00", "Ciclo de cocina", "Cocina"],
    ["15:30", "Tarde de entretenimiento", "Entretenimiento"],
    ["18:00", "Juego de preguntas", "Entretenimiento"],
    ["20:00", "Noticiero central", "Noticias"],
    ["21:30", "Ficción de la noche", "Ficción"],
    ["23:00", "Late night", "Humor"],
  ],
  deportes: [
    ["06:00", "Resumen deportivo", "Deportes"],
    ["09:00", "Mesa de análisis", "Deportes"],
    ["12:00", "Noticiero deportivo", "Deportes"],
    ["14:00", "Clásicos inolvidables", "Deportes"],
    ["16:00", "Previa del fin de semana", "Deportes"],
    ["18:00", "Transmisión en vivo", "Deportes"],
    ["20:30", "Fútbol en vivo", "Fútbol"],
    ["23:00", "Central de goles", "Deportes"],
  ],
};

export async function generateDemoTv(now = new Date(), tz = DEFAULT_TZ) {
  const channels = await db.select().from(tvChannels);
  const [y, m, d] = dateKey(now, tz).split("-").map(Number);
  await db.delete(tvPrograms).where(eq(tvPrograms.source, "DEMO"));
  let n = 0;
  for (const ch of channels) {
    // No pisar canales que ya tienen programación manual cargada
    const manual = await db
      .select({ id: tvPrograms.id })
      .from(tvPrograms)
      .where(and(eq(tvPrograms.channelId, ch.id), eq(tvPrograms.source, "MANUAL")))
      .limit(1);
    if (manual.length) continue;
    const grid = ch.category === "Deportes" ? GRIDS.deportes : GRIDS.aire;
    // Ayer y hoy: así el programa de trasnoche cubre la madrugada.
    const rows = [-1, 0].flatMap((off) => grid.map(([hhmm, title, category], i) => {
      const day = d + off;
      const [hh, mm] = hhmm.split(":").map(Number);
      const startsAt = zonedTimeToUtc(y, m, day, hh, mm, tz);
      const next = grid[i + 1]?.[0] ?? "06:00";
      const [nh, nm] = next.split(":").map(Number);
      const endsAt = zonedTimeToUtc(y, m, grid[i + 1] ? day : day + 1, nh, nm, tz);
      return {
        channelId: ch.id,
        title: `${title}`,
        category,
        description: "Programación de ejemplo. Cargá la grilla real desde el backoffice.",
        startsAt,
        endsAt,
        source: "DEMO" as const,
      };
    }));
    await db.insert(tvPrograms).values(rows);
    n += rows.length;
  }
  return n;
}
