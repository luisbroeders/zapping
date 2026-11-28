import "server-only";
import { and, eq, isNotNull, lt, ne, desc, gte, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  availabilities,
  followedSports,
  listItems,
  platforms,
  sportEvents,
  sports,
  subscriptions,
  titles,
  tvPrograms,
  userSports,
  youtubeChannels,
  youtubeVideos,
  type IntegrationHealth,
} from "@/db/schema";
import { env, integrationConfig } from "@/lib/env";
import { getOwner } from "@/lib/owner";
import { dateKey, dayRange } from "@/lib/time";
import { recordRun, SOURCES, type SourceId } from "@/lib/integrations/status";
import { generateDemoSports, generateDemoTitles, generateDemoTv, generateDemoYouTube } from "@/lib/demo/generate";
import { activeSportsProvider, type NormalizedSportEvent } from "@/lib/integrations/sports";
import * as yt from "@/lib/integrations/youtube";
import * as tmdb from "@/lib/integrations/tmdb";
import * as jw from "@/lib/integrations/justwatch";

/**
 * Jobs de sincronización. Leen las APIs externas y guardan datos normalizados
 * en la base. La landing SOLO lee de la base: si una API falla, se sigue
 * mostrando lo último guardado junto con la hora de la última actualización.
 */

interface JobResult {
  health: IntegrationHealth;
  items: number;
  error?: string | null;
}

const running = new Set<SourceId>();

export async function runSync(source: SourceId | "all") {
  const list = source === "all" ? [...SOURCES] : [source];
  const results: Record<string, JobResult & { durationMs: number }> = {};
  for (const s of list) {
    if (running.has(s)) {
      results[s] = { health: "OK", items: 0, error: "Ya había una sincronización en curso", durationMs: 0 };
      continue;
    }
    running.add(s);
    const t0 = Date.now();
    let r: JobResult;
    try {
      r = await JOBS[s]();
    } catch (err) {
      r = { health: "ERROR", items: 0, error: (err as Error).message.slice(0, 500) };
    } finally {
      running.delete(s);
    }
    const durationMs = Date.now() - t0;
    await recordRun(s, { ...r, durationMs });
    results[s] = { ...r, durationMs };
  }
  return results;
}

const JOBS: Record<SourceId, () => Promise<JobResult>> = {
  sports: syncSports,
  youtube: syncYouTube,
  tmdb: syncTmdb,
  availability: syncAvailability,
  tv: syncTv,
};

async function requireOwner() {
  const owner = await getOwner();
  if (!owner) throw new Error("No hay usuario creado. Corré `npm run db:seed` o `npm run create-admin`.");
  return owner;
}

// ───────────────────────── Deportes ─────────────────────────

async function syncSports(): Promise<JobResult> {
  const owner = await requireOwner();
  const provider = activeSportsProvider();
  if (!provider) {
    if (!env().DEMO_MODE) return { health: "DISABLED", items: 0 };
    return { health: "DEMO", items: await generateDemoSports() };
  }

  const mySports = await db
    .select({ id: sports.id, slug: sports.slug, externalName: sports.externalName })
    .from(userSports)
    .innerJoin(sports, eq(userSports.sportId, sports.id))
    .where(eq(userSports.userId, owner.id));
  const follows = await db.select().from(followedSports).where(eq(followedSports.userId, owner.id));
  if (!mySports.length || !follows.length) {
    return { health: "OK", items: 0, error: "No hay deportes ni competencias seguidas configuradas" };
  }

  // Un día local de Argentina cruza dos fechas UTC: pedimos hoy, mañana y pasado (UTC).
  const { start } = dayRange(new Date(), env().APP_TIMEZONE);
  const dates = [0, 1, 2].map((i) => dateKey(new Date(start.getTime() + i * 86_400_000), "UTC"));
  const events: NormalizedSportEvent[] = [];
  try {
    for (const d of dates) events.push(...(await provider.fetchDay(d, mySports)));
  } catch (err) {
    // Si la fuente falla y no hay datos reales guardados, mostramos ejemplos para no dejar la sección vacía.
    const real = await db.select({ id: sportEvents.id }).from(sportEvents).where(ne(sportEvents.source, "DEMO")).limit(1);
    if (env().DEMO_MODE && !real.length) {
      const items = await generateDemoSports();
      return { health: "ERROR", items, error: `${(err as Error).message} — mostrando datos de ejemplo` };
    }
    throw err;
  }

  const sportIdBySlug = Object.fromEntries(mySports.map((s) => [s.slug, s.id]));
  const norm = (s: string | null | undefined) => (s ?? "").trim().toLowerCase();

  let items = 0;
  for (const e of events) {
    const sportId = sportIdBySlug[e.sportSlug];
    const forSport = follows.filter((f) => f.sportId === sportId);
    const team = forSport.find(
      (f) =>
        f.type === "TEAM" &&
        ((f.externalId && (f.externalId === e.homeExternalId || f.externalId === e.awayExternalId)) ||
          norm(f.name) === norm(e.homeName) ||
          norm(f.name) === norm(e.awayName)),
    );
    const comp = forSport.find(
      (f) =>
        f.type === "COMPETITION" &&
        ((f.externalId && f.externalId === e.competitionExternalId) || norm(f.name) === norm(e.competition)),
    );
    const match = team ?? comp;
    if (!match) continue;

    const values = {
      source: e.source,
      externalId: e.externalId,
      sportId,
      competition: e.competition,
      competitionExternalId: e.competitionExternalId,
      title: e.title,
      homeName: e.homeName,
      awayName: e.awayName,
      homeExternalId: e.homeExternalId,
      awayExternalId: e.awayExternalId,
      startsAt: e.startsAt,
      status: e.status,
      statusDetail: e.statusDetail,
      scoreHome: e.scoreHome,
      scoreAway: e.scoreAway,
      venue: e.venue,
      broadcasters: e.broadcasters,
      imageUrl: e.imageUrl,
      description: e.description,
      platformId: match.preferredPlatformId,
    };
    const { source: _s, externalId: _e, ...updatable } = values;
    await db
      .insert(sportEvents)
      .values(values)
      .onConflictDoUpdate({ target: [sportEvents.source, sportEvents.externalId], set: updatable });
    items++;
  }

  // Con datos reales, sacamos los de ejemplo y limpiamos lo viejo.
  await db.delete(sportEvents).where(eq(sportEvents.source, "DEMO"));
  await db.delete(sportEvents).where(lt(sportEvents.startsAt, new Date(Date.now() - 3 * 86_400_000)));
  return { health: "OK", items };
}

// ───────────────────────── YouTube ─────────────────────────

async function syncYouTube(): Promise<JobResult> {
  const owner = await requireOwner();
  const channels = await db
    .select()
    .from(youtubeChannels)
    .where(and(eq(youtubeChannels.userId, owner.id), eq(youtubeChannels.isDemo, false), eq(youtubeChannels.enabled, true)));

  if (!channels.length) {
    if (!env().DEMO_MODE) return { health: "DISABLED", items: 0, error: "No hay canales configurados" };
    return { health: "DEMO", items: await generateDemoYouTube(owner.id) };
  }

  // Hay canales reales: retiramos los de ejemplo.
  await db.delete(youtubeChannels).where(eq(youtubeChannels.isDemo, true));

  const hasKey = integrationConfig().youtube;
  const errors: string[] = [];
  let items = 0;
  for (const ch of channels) {
    try {
      let videos: yt.YtVideo[];
      let source: "YOUTUBE" | "YOUTUBE_RSS";
      if (hasKey) {
        let uploads = ch.uploadsPlaylistId;
        if (!uploads) {
          const info = await yt.resolveChannel(ch.channelId);
          uploads = info.uploadsPlaylistId;
          await db
            .update(youtubeChannels)
            .set({ uploadsPlaylistId: uploads, thumbnailUrl: info.thumbnailUrl, handle: info.handle })
            .where(eq(youtubeChannels.id, ch.id));
        }
        videos = await yt.latestVideos(uploads, 12);
        if (env().YOUTUBE_SEARCH_LIVE && ch.showLives) {
          const live = await yt.liveNow(ch.channelId);
          const known = new Set(videos.map((v) => v.videoId));
          videos.push(...live.filter((v) => !known.has(v.videoId)));
        }
        source = "YOUTUBE";
      } else {
        videos = (await yt.rssVideos(ch.channelId)).videos.slice(0, 12);
        source = "YOUTUBE_RSS";
      }

      for (const v of videos) {
        const values = {
          id: v.videoId,
          channelRefId: ch.id,
          title: v.title,
          description: v.description.slice(0, 1000),
          thumbnailUrl: v.thumbnailUrl,
          publishedAt: v.publishedAt,
          durationSec: v.durationSec,
          liveStatus: v.liveStatus,
          scheduledStart: v.scheduledStart,
          actualStart: v.actualStart,
          actualEnd: v.actualEnd,
          concurrentViewers: v.concurrentViewers,
          source,
        };
        const { id: _id, ...set } = values;
        // RSS no informa estado de live ni duración: no pisamos lo que haya traído la API.
        const safeSet = source === "YOUTUBE_RSS" ? { title: set.title, thumbnailUrl: set.thumbnailUrl } : set;
        await db.insert(youtubeVideos).values(values).onConflictDoUpdate({ target: youtubeVideos.id, set: safeSet });
        items++;
      }
      await db.update(youtubeChannels).set({ lastSyncedAt: new Date() }).where(eq(youtubeChannels.id, ch.id));
    } catch (err) {
      errors.push(`${ch.title}: ${(err as Error).message}`);
    }
  }
  // Retener solo los últimos 30 días
  await db.delete(youtubeVideos).where(lt(youtubeVideos.publishedAt, new Date(Date.now() - 30 * 86_400_000)));

  if (errors.length === channels.length) return { health: "ERROR", items, error: errors.join(" | ").slice(0, 500) };
  return {
    health: "OK",
    items,
    error: [!hasKey ? "Sin YOUTUBE_API_KEY: usando RSS (sin datos de lives)" : null, ...errors]
      .filter(Boolean)
      .join(" | ")
      .slice(0, 500) || null,
  };
}

// ───────────────────────── TMDB ─────────────────────────

/** Alias de nombres de proveedor en TMDB → slug de nuestra plataforma. */
const PROVIDER_ALIASES: Record<string, string[]> = {
  netflix: ["netflix"],
  "disney-plus": ["disney plus", "disney+"],
  "prime-video": ["amazon prime video", "prime video"],
  "hbo-max": ["hbo max", "max"],
  "paramount-plus": ["paramount plus", "paramount+"],
  "apple-tv": ["apple tv+", "apple tv plus", "apple tv"],
  youtube: ["youtube"],
};

async function mapTmdbProviders(region: string) {
  const unmapped = await db.select().from(platforms).where(sql`${platforms.tmdbProviderId} is null`);
  if (!unmapped.length) return;
  const list = [...(await tmdb.regionProviders("movie", region)), ...(await tmdb.regionProviders("tv", region))];
  for (const p of unmapped) {
    const aliases = PROVIDER_ALIASES[p.slug] ?? [p.name.toLowerCase()];
    const hit = list.find((x) => aliases.includes(x.provider_name.trim().toLowerCase()));
    if (hit) await db.update(platforms).set({ tmdbProviderId: hit.provider_id }).where(eq(platforms.id, p.id));
  }
}

async function upsertTitle(t: tmdb.NormalizedTitle, extra: Partial<typeof titles.$inferInsert> = {}) {
  const values = { source: "TMDB" as const, ...t, ...extra };
  const { tmdbId: _t, type: _ty, source: _s, ...set } = values;
  const [row] = await db
    .insert(titles)
    .values(values)
    .onConflictDoUpdate({ target: [titles.type, titles.tmdbId], set })
    .returning({ id: titles.id });
  return row.id;
}

async function syncTmdb(): Promise<JobResult> {
  const owner = await requireOwner();
  if (!integrationConfig().tmdb) {
    if (!env().DEMO_MODE) return { health: "DISABLED", items: 0 };
    return { health: "DEMO", items: await generateDemoTitles(owner.id, owner.region) };
  }
  const region = owner.region;
  await mapTmdbProviders(region);

  const myProviders = (
    await db
      .select({ tmdb: platforms.tmdbProviderId })
      .from(subscriptions)
      .innerJoin(platforms, eq(subscriptions.platformId, platforms.id))
      .where(and(eq(subscriptions.userId, owner.id), eq(subscriptions.active, true), isNotNull(platforms.tmdbProviderId)))
  )
    .map((r) => r.tmdb!)
    .filter(Boolean);

  let items = 0;
  // 1) Tendencias del día
  await db.update(titles).set({ isTrending: false }).where(eq(titles.isTrending, true));
  for (const it of await tmdb.trending("all", "day")) {
    const n = tmdb.normalize(it);
    if (!n) continue;
    await upsertTitle(n, { isTrending: true });
    items++;
  }

  // 2) Novedades en mis plataformas (últimos 60 días) + populares en mis plataformas
  const since = dateKey(new Date(Date.now() - 60 * 86_400_000), "UTC");
  for (const type of ["movie", "tv"] as const) {
    const lists = [
      await tmdb.discover(type, { region, providerIds: myProviders, sinceDate: since }),
      await tmdb.discover(type, { region, providerIds: myProviders }),
    ];
    for (const it of lists.flat()) {
      const n = tmdb.normalize(it, type);
      if (!n) continue;
      await upsertTitle(n);
      items++;
    }
  }

  // 3) Series que sigo: último y próximo episodio
  const following = await db
    .select({ id: titles.id, tmdbId: titles.tmdbId })
    .from(listItems)
    .innerJoin(titles, eq(listItems.titleId, titles.id))
    .where(and(eq(listItems.userId, owner.id), eq(listItems.kind, "FOLLOWING"), eq(titles.type, "SERIES"), isNotNull(titles.tmdbId)));
  for (const s of following) {
    const d = await tmdb.tvDetails(s.tmdbId!);
    const ep = (e?: { season_number: number; episode_number: number } | null) =>
      e ? `T${e.season_number} E${e.episode_number}` : null;
    await db
      .update(titles)
      .set({
        latestSeason: d.number_of_seasons ?? null,
        lastEpisodeAirDate: d.last_episode_to_air?.air_date ? new Date(`${d.last_episode_to_air.air_date}T12:00:00Z`) : null,
        lastEpisodeLabel: ep(d.last_episode_to_air),
        nextEpisodeAirDate: d.next_episode_to_air?.air_date ? new Date(`${d.next_episode_to_air.air_date}T12:00:00Z`) : null,
        nextEpisodeLabel: ep(d.next_episode_to_air),
      })
      .where(eq(titles.id, s.id));
    items++;
  }

  // Con catálogo real, retiramos los títulos de ejemplo.
  await db.delete(titles).where(eq(titles.source, "DEMO"));
  return { health: "OK", items };
}

// ───────────────────────── Disponibilidad ─────────────────────────

async function syncAvailability(): Promise<JobResult> {
  const owner = await requireOwner();
  const cfg = integrationConfig();
  if (!cfg.tmdb && !cfg.justwatch) {
    return env().DEMO_MODE ? { health: "DEMO", items: 0 } : { health: "DISABLED", items: 0 };
  }
  const region = owner.region;
  const allPlatforms = await db.select().from(platforms);
  const byTmdb = new Map(allPlatforms.filter((p) => p.tmdbProviderId).map((p) => [p.tmdbProviderId!, p.id]));
  const byJw = new Map(allPlatforms.filter((p) => p.justwatchProviderId).map((p) => [p.justwatchProviderId!, p.id]));

  const candidates = await db
    .select({ id: titles.id, tmdbId: titles.tmdbId, type: titles.type })
    .from(titles)
    .where(and(isNotNull(titles.tmdbId), ne(titles.source, "DEMO"), gte(titles.updatedAt, new Date(Date.now() - 7 * 86_400_000))))
    .orderBy(desc(titles.popularity))
    .limit(150);

  let items = 0;
  const errors: string[] = [];
  for (const t of candidates) {
    try {
      const rows: (typeof availabilities.$inferInsert)[] = [];
      if (cfg.justwatch) {
        const res = await jw.offersByTmdbId(t.type === "MOVIE" ? "movie" : "show", t.tmdbId!);
        for (const o of res.offers) {
          const platformId = byJw.get(o.providerId);
          if (platformId) rows.push({ titleId: t.id, platformId, region, offerType: o.monetization, url: o.url, source: "JUSTWATCH" });
        }
      }
      if (!rows.length && cfg.tmdb) {
        const wp = await tmdb.watchProviders(t.type === "MOVIE" ? "movie" : "tv", t.tmdbId!, region);
        const groups: [keyof tmdb.WatchProvidersResult, "FLATRATE" | "FREE" | "ADS"][] = [
          ["flatrate", "FLATRATE"],
          ["free", "FREE"],
          ["ads", "ADS"],
        ];
        for (const [k, offerType] of groups) {
          for (const p of (wp?.[k] as { provider_id: number }[] | undefined) ?? []) {
            const platformId = byTmdb.get(p.provider_id);
            if (platformId) rows.push({ titleId: t.id, platformId, region, offerType, url: null, source: "TMDB" });
          }
        }
      }
      await db.delete(availabilities).where(and(eq(availabilities.titleId, t.id), eq(availabilities.region, region)));
      if (rows.length) await db.insert(availabilities).values(rows).onConflictDoNothing();
      items += rows.length;
    } catch (err) {
      errors.push((err as Error).message);
      if (errors.length > 5) break; // no insistir si la API está caída
    }
  }
  if (errors.length && items === 0) return { health: "ERROR", items, error: errors.slice(0, 3).join(" | ") };
  return { health: "OK", items, error: errors.length ? `${errors.length} errores parciales` : null };
}

// ───────────────────────── TV ─────────────────────────

async function syncTv(): Promise<JobResult> {
  // Limpieza de programas viejos
  await db.delete(tvPrograms).where(lt(tvPrograms.endsAt, new Date(Date.now() - 2 * 86_400_000)));
  const manual = await db
    .select({ id: tvPrograms.id })
    .from(tvPrograms)
    .where(and(eq(tvPrograms.source, "MANUAL"), gte(tvPrograms.endsAt, new Date())));
  let demo = 0;
  if (env().DEMO_MODE) demo = await generateDemoTv(new Date(), env().APP_TIMEZONE);
  return { health: manual.length ? "OK" : demo ? "DEMO" : "OK", items: manual.length + demo };
}

