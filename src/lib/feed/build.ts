import "server-only";
import { and, asc, desc, eq, gt, gte, inArray, lt, lte, or } from "drizzle-orm";
import { db } from "@/db";
import {
  availabilities,
  followedSports,
  interests,
  listItems,
  platforms,
  preferences,
  sportChannelMappings,
  sportEvents,
  sports,
  subscriptions,
  titles,
  tvChannels,
  tvPrograms,
  userSports,
  youtubeChannels,
  youtubeVideos,
} from "@/db/schema";
import { env } from "@/lib/env";
import { getOwner } from "@/lib/owner";
import { genreLabel } from "@/lib/genres";
import { platformSearchUrl, safeExternalUrl, youtubeVideoUrl } from "@/lib/links";
import { dateKey, dayRange, formatDuration, formatTime, friendlyWhen, minutesBetween, timeAgo } from "@/lib/time";
import { getStatuses, SOURCE_LABELS, SOURCES } from "@/lib/integrations/status";
import { statusBySchedule } from "@/lib/integrations/sports/schedule";
import type { Feed, FeedItem, FeedPlatform, FeedSection, TvRow } from "./types";

type PlatformRow = typeof platforms.$inferSelect;

const toFP = (p: PlatformRow | null | undefined): FeedPlatform | null =>
  p ? { name: p.name, slug: p.slug, color: p.color } : null;

function cta(p: PlatformRow | null | undefined, url: string | null | undefined, fallbackLabel = "Ver") {
  const safe = safeExternalUrl(url) ?? safeExternalUrl(p?.homeUrl);
  if (!safe) return null;
  return { label: p ? `Ver en ${p.name}` : fallbackLabel, url: safe };
}

/**
 * Arma el feed "¿Qué veo hoy?" leyendo solo de la base de datos.
 * Prioriza: en vivo → próximos de hoy → episodios nuevos → videos nuevos →
 * novedades en mis plataformas → recomendaciones → canales de TV.
 */
export async function buildFeed(opts: { day?: "hoy" | "manana"; now?: Date } = {}): Promise<Feed> {
  const now = opts.now ?? new Date();
  const day = opts.day ?? "hoy";
  const tz = env().APP_TIMEZONE;
  const owner = await getOwner();
  const region = owner?.region ?? env().DEFAULT_REGION;
  const { start: dayStart, end: dayEnd } = dayRange(now, tz, day === "manana" ? 1 : 0);
  const windowStart = day === "hoy" ? new Date(Math.min(now.getTime(), dayStart.getTime())) : dayStart;

  const [allPlatforms, subs, pref, myInterests, follows, statuses] = await Promise.all([
    db.select().from(platforms).orderBy(asc(platforms.sortOrder)),
    owner ? db.select().from(subscriptions).where(and(eq(subscriptions.userId, owner.id), eq(subscriptions.active, true))) : [],
    owner ? db.query.preferences.findFirst({ where: eq(preferences.userId, owner.id) }) : undefined,
    owner ? db.select().from(interests).where(eq(interests.userId, owner.id)) : [],
    owner ? db.select().from(followedSports).where(eq(followedSports.userId, owner.id)) : [],
    getStatuses(),
  ]);
  const platformById = new Map(allPlatforms.map((p) => [p.id, p]));
  const enabledPlatformIds = new Set(allPlatforms.filter((p) => p.enabled).map((p) => p.id));
  const subscribed = new Set(subs.map((s) => s.platformId).filter((id) => enabledPlatformIds.has(id)));
  const youtubePlatform = allPlatforms.find((p) => p.slug === "youtube") ?? null;
  const excluded = new Set(pref?.excludedGenres ?? []);
  const favGenres = new Set(pref?.favoriteGenres ?? []);
  const langs = new Set(pref?.languages ?? []);

  // ── Deportes ──
  // Se guardan todos los eventos del proveedor; acá se filtra por deportes seguidos
  // y por plataformas con suscripción activa (resueltas con sport_channel_mappings).
  const [sportRows, mySports, channelMaps] = await Promise.all([
    db
      .select({ e: sportEvents, s: sports })
      .from(sportEvents)
      .innerJoin(sports, eq(sportEvents.sportId, sports.id))
      .where(
        or(
          eq(sportEvents.status, "LIVE"),
          // En vivo por horario: empezó y todavía no llegó al fin estimado.
          and(lte(sportEvents.startsAt, now), gt(sportEvents.endsAt, now)),
          and(gte(sportEvents.startsAt, dayStart), lt(sportEvents.startsAt, dayEnd)),
        ),
      )
      .orderBy(asc(sportEvents.startsAt)),
    owner ? db.select({ sportId: userSports.sportId }).from(userSports).where(eq(userSports.userId, owner.id)) : [],
    db.select().from(sportChannelMappings),
  ]);
  const followedSportIds = new Set(mySports.map((r) => r.sportId));
  const platformByChannel = new Map(channelMaps.map((m) => [`${m.source}:${m.channelSlug}`, m.platformId]));
  const followedTeams = new Set(follows.filter((f) => f.type === "TEAM").map((f) => f.name.toLowerCase()));

  const sportItems: FeedItem[] = [];
  for (const { e, s } of sportRows) {
    if (!followedSportIds.has(s.id)) continue;

    // Plataformas y botones. Eventos con canales (proveedor real): un botón por plataforma
    // con suscripción activa; los canales sin plataforma se muestran solo con el nombre.
    // Eventos sin canales (ejemplo): plataforma fija del evento, como antes.
    let buttonPlatforms: PlatformRow[] = [];
    let channelNames: string[] = [];
    if (e.channels.length) {
      const mapped = e.channels.map((c) => {
        const pid = platformByChannel.get(`${e.source}:${c.slug}`);
        return { channel: c, platform: pid ? (platformById.get(pid) ?? null) : null };
      });
      const usable = mapped.filter((m) => m.platform && subscribed.has(m.platform.id));
      // Tiene plataformas conocidas pero ninguna contratada: no se puede ver, se oculta.
      if (mapped.some((m) => m.platform) && !usable.length) continue;
      buttonPlatforms = [...new Map(usable.map((m) => [m.platform!.id, m.platform!])).values()].sort((a, b) => a.sortOrder - b.sortOrder);
      channelNames = mapped.filter((m) => !usable.includes(m)).map((m) => m.channel.name);
    } else {
      const p = e.platformId ? platformById.get(e.platformId) : null;
      if (p) buttonPlatforms = [p];
    }
    const p = buttonPlatforms[0] ?? null;
    const ctas = buttonPlatforms.map((bp) => cta(bp, e.channels.length ? null : e.watchUrl)).filter((c): c is NonNullable<typeof c> => c !== null);

    // Estado: los eventos con fin estimado se calculan por horario; el resto usa el estado guardado.
    const st = e.endsAt && e.source !== "DEMO" ? statusBySchedule(e.startsAt, e.endsAt, now) : e.status;
    if (day === "manana" && st === "LIVE") continue;
    const mins = minutesBetween(now, e.startsAt);
    const status: FeedItem["status"] =
      st === "LIVE"
        ? { code: "LIVE", label: "En vivo ahora", detail: e.statusDetail }
        : st === "FINISHED"
          ? { code: "FINISHED", label: "Finalizado" }
          : st === "POSTPONED" || st === "CANCELLED"
            ? { code: "POSTPONED", label: st === "POSTPONED" ? "Postergado" : "Suspendido" }
            : mins > 0 && mins <= 60
              ? { code: "SOON", label: `Empieza en ${mins} min` }
              : { code: dateKey(e.startsAt, tz) === dateKey(now, tz) ? "TODAY" : "UPCOMING", label: friendlyWhen(e.startsAt, now, tz) };
    const isFollowedTeam = [e.homeName, e.awayName].some((n) => n && followedTeams.has(n.toLowerCase()));
    const showScore = st === "LIVE" || st === "FINISHED";
    sportItems.push({
      id: `sport:${e.id}`,
      kind: "sport",
      title: e.homeName && e.awayName ? `${e.homeName} vs ${e.awayName}` : e.title,
      subtitle: e.competition,
      description: e.description ?? (e.venue ? `Estadio: ${e.venue}` : null),
      imageUrl: e.imageUrl,
      platform: toFP(p),
      platforms: buttonPlatforms.map((bp) => toFP(bp)!),
      startsAt: e.startsAt.toISOString(),
      endsAt: e.endsAt?.toISOString() ?? null,
      status,
      category: s.name,
      sport: s.name,
      meta: [formatTime(e.startsAt, tz) + " h", ...(e.venue ? [e.venue] : [])],
      score: showScore && e.scoreHome !== null && e.scoreAway !== null ? `${e.scoreHome} – ${e.scoreAway}` : null,
      cta: ctas[0] ?? null,
      ctas,
      channelNames,
      isDemo: e.source === "DEMO",
      followed: isFollowedTeam,
      rank: (st === "LIVE" ? 1000 : 0) + (isFollowedTeam ? 200 : 0) - Math.abs(mins) / 10,
    } satisfies FeedItem);
  }

  // ── YouTube ──
  const ytRows = owner
    ? await db
        .select({ v: youtubeVideos, c: youtubeChannels })
        .from(youtubeVideos)
        .innerJoin(youtubeChannels, eq(youtubeVideos.channelRefId, youtubeChannels.id))
        .where(
          and(
            eq(youtubeChannels.userId, owner.id),
            eq(youtubeChannels.enabled, true),
            or(
              inArray(youtubeVideos.liveStatus, ["LIVE", "UPCOMING"]),
              gte(youtubeVideos.publishedAt, new Date(now.getTime() - 7 * 86_400_000)),
            ),
          ),
        )
        .orderBy(desc(youtubeVideos.publishedAt))
    : [];

  const ytItems: FeedItem[] = ytRows
    .filter(({ v, c }) =>
      v.liveStatus === "LIVE" ? c.showLives : v.liveStatus === "UPCOMING" ? c.showUpcoming : c.showVideos,
    )
    .filter(({ v }) => !(v.liveStatus === "UPCOMING" && v.scheduledStart && v.scheduledStart.getTime() < now.getTime() - 6 * 3600_000))
    .map(({ v, c }) => {
      const isDemo = v.source === "DEMO";
      const url = isDemo ? platformSearchUrl(youtubePlatform?.searchUrlTemplate, v.title) : youtubeVideoUrl(v.id);
      const start = v.scheduledStart ?? v.actualStart;
      const mins = start ? minutesBetween(now, start) : 0;
      const status: FeedItem["status"] =
        v.liveStatus === "LIVE"
          ? { code: "LIVE", label: "En vivo ahora", detail: v.concurrentViewers ? `${v.concurrentViewers.toLocaleString("es-AR")} mirando` : null }
          : v.liveStatus === "UPCOMING" && start
            ? mins > 0 && mins <= 60
              ? { code: "SOON", label: `Stream en ${mins} min` }
              : { code: dateKey(start, tz) === dateKey(now, tz) ? "TODAY" : "UPCOMING", label: `Stream ${friendlyWhen(start, now, tz)}` }
            : { code: "NEW_VIDEO", label: `Nuevo · ${timeAgo(v.publishedAt, now)}` };
      const ageH = (now.getTime() - v.publishedAt.getTime()) / 3600_000;
      return {
        id: `yt:${v.id}`,
        kind: "youtube",
        title: v.title,
        subtitle: c.title,
        description: v.description?.slice(0, 220) || null,
        imageUrl: v.thumbnailUrl,
        platform: toFP(youtubePlatform),
        startsAt: (start ?? v.publishedAt).toISOString(),
        status,
        category: c.category,
        channel: c.title,
        meta: [formatDuration(v.durationSec), c.category].filter((x): x is string => Boolean(x)),
        cta: url ? { label: "Ver en YouTube", url } : null,
        isDemo,
        rank: (v.liveStatus === "LIVE" ? 900 : 0) + (200 - c.priority) - ageH,
      } satisfies FeedItem;
    });

  // ── Películas y series ──
  const titleRows = await db.query.titles.findMany({
    with: { availabilities: { where: eq(availabilities.region, region) } },
    orderBy: [desc(titles.popularity)],
    limit: 400,
  });
  const followedTitleIds = new Set(
    owner
      ? (
          await db
            .select({ id: listItems.titleId })
            .from(listItems)
            .where(and(eq(listItems.userId, owner.id), eq(listItems.kind, "FOLLOWING")))
        ).map((r) => r.id)
      : [],
  );
  const interestTerms = myInterests.map((i) => i.name.toLowerCase());
  const w = {
    newR: pref?.weightNewReleases ?? 7,
    trend: pref?.weightTrending ?? 5,
    rec: pref?.weightRecommendations ?? 6,
  };

  type TitleRow = (typeof titleRows)[number];
  const bestOffer = (t: TitleRow) => {
    const offers = t.availabilities
      .filter((a) => subscribed.has(a.platformId) && ["FLATRATE", "FREE", "ADS"].includes(a.offerType))
      .map((a) => ({ a, p: platformById.get(a.platformId)! }))
      .filter((x) => x.p)
      .sort((x, y) => x.p.sortOrder - y.p.sortOrder);
    return offers[0] ?? null;
  };

  const toTitleItem = (t: TitleRow, status: FeedItem["status"], rank: number): FeedItem => {
    const offer = bestOffer(t);
    const p = offer?.p ?? null;
    const url = offer?.a.url ?? platformSearchUrl(p?.searchUrlTemplate, t.title) ?? p?.homeUrl;
    return {
      id: `title:${t.id}`,
      kind: t.type === "MOVIE" ? "movie" : "series",
      title: t.title,
      subtitle: [t.type === "MOVIE" ? "Película" : "Serie", t.year].filter(Boolean).join(" · "),
      description: t.overview,
      imageUrl: t.posterUrl,
      platform: toFP(p),
      startsAt: t.releaseDate?.toISOString() ?? null,
      status,
      category: t.genres[0] ? genreLabel(t.genres[0]) : null,
      genres: t.genres.map(genreLabel),
      meta: [t.type === "MOVIE" ? "Película" : "Serie", ...(t.year ? [String(t.year)] : []), ...t.genres.slice(0, 2).map(genreLabel)],
      cta: cta(p, url),
      isDemo: t.source === "DEMO",
      followed: followedTitleIds.has(t.id),
      rank,
    };
  };

  const visibleTitles = titleRows.filter((t) => !t.genres.some((g) => excluded.has(g)));
  const onMyPlatforms = visibleTitles.filter((t) => bestOffer(t));
  const daysSince = (d: Date | null) => (d ? (now.getTime() - d.getTime()) / 86_400_000 : Infinity);

  // Episodios nuevos (series que sigo): último episodio en los últimos 7 días o episodio hoy
  const episodeItems = visibleTitles
    .filter((t) => t.type === "SERIES" && followedTitleIds.has(t.id))
    .flatMap((t) => {
      const lastDays = daysSince(t.lastEpisodeAirDate);
      const nextToday = t.nextEpisodeAirDate && dateKey(t.nextEpisodeAirDate, tz) === dateKey(now, tz);
      if (nextToday) return [toTitleItem(t, { code: "EPISODE_TODAY", label: "Episodio nuevo hoy", detail: t.nextEpisodeLabel }, 500)];
      if (lastDays <= 7) {
        const isNewSeason = /E1$/.test(t.lastEpisodeLabel ?? "");
        return [
          toTitleItem(
            t,
            { code: "NEW_EPISODE", label: isNewSeason ? "Nueva temporada" : "Nuevo episodio", detail: t.lastEpisodeLabel },
            400 - lastDays * 10,
          ),
        ];
      }
      return [];
    })
    .sort((a, b) => b.rank - a.rank);

  // Novedades en mis plataformas: estrenos de los últimos 45 días
  const newItems = onMyPlatforms
    .filter((t) => daysSince(t.releaseDate) <= 45 && daysSince(t.releaseDate) >= -1)
    .map((t) => {
      const d = daysSince(t.releaseDate);
      const status: FeedItem["status"] = d <= 7 ? { code: "PREMIERE", label: d < 1 ? "Estreno de hoy" : "Estreno" } : { code: "AVAILABLE", label: "Disponible" };
      return toTitleItem(t, status, w.newR * (45 - d) + (t.popularity ?? 0) / 10);
    })
    .sort((a, b) => b.rank - a.rank);
  const newIds = new Set(newItems.map((i) => i.id));

  // Recomendado para vos: géneros, idioma, tendencias e intereses
  const recItems = onMyPlatforms
    .filter((t) => !newIds.has(`title:${t.id}`))
    .map((t) => {
      const genreHits = t.genres.filter((g) => favGenres.has(g)).length;
      const text = `${t.title} ${t.overview ?? ""}`.toLowerCase();
      const interestHit = interestTerms.some((term) => term && text.includes(term));
      const rank =
        genreHits * w.rec * 3 +
        (t.isTrending ? w.trend * 3 : 0) +
        (t.originalLanguage && langs.has(t.originalLanguage) ? 4 : 0) +
        (interestHit ? 25 : 0) +
        Math.log10((t.popularity ?? 1) + 1) * 4;
      const why = interestHit ? "Por tus intereses" : genreHits ? `Porque te gusta ${genreLabel(t.genres.find((g) => favGenres.has(g))!)}` : t.isTrending ? "En tendencia" : "Disponible";
      return toTitleItem(t, { code: "AVAILABLE", label: why }, rank);
    })
    .sort((a, b) => b.rank - a.rank);

  // ── TV ──
  const channelRows = await db.query.tvChannels.findMany({
    where: eq(tvChannels.enabled, true),
    orderBy: [desc(tvChannels.favorite), asc(tvChannels.sortOrder)],
    with: {
      programs: {
        where: and(gte(tvPrograms.endsAt, day === "hoy" ? now : dayStart), lt(tvPrograms.startsAt, dayEnd)),
        orderBy: [asc(tvPrograms.startsAt)],
        limit: 3,
      },
    },
  });
  const tv: TvRow[] = channelRows.map((ch) => {
    const progToItem = (pr: (typeof ch.programs)[number], isNow: boolean): FeedItem => {
      const total = pr.endsAt.getTime() - pr.startsAt.getTime();
      return {
        id: `tv:${pr.id}`,
        kind: "tv",
        title: pr.title,
        subtitle: ch.name,
        description: pr.description,
        platform: { name: ch.name, slug: ch.slug, color: ch.color },
        startsAt: pr.startsAt.toISOString(),
        endsAt: pr.endsAt.toISOString(),
        status: isNow
          ? { code: "LIVE", label: "En vivo ahora", detail: `hasta las ${formatTime(pr.endsAt, tz)}` }
          : { code: "NEXT", label: `A las ${formatTime(pr.startsAt, tz)}` },
        category: pr.category,
        channel: ch.name,
        meta: [`${formatTime(pr.startsAt, tz)}–${formatTime(pr.endsAt, tz)}`],
        progress: isNow && total > 0 ? Math.min(1, Math.max(0, (now.getTime() - pr.startsAt.getTime()) / total)) : null,
        cta: safeExternalUrl(ch.watchUrl) ? { label: `Ver en ${ch.name}`, url: safeExternalUrl(ch.watchUrl)! } : null,
        isDemo: pr.source === "DEMO",
        rank: 0,
      };
    };
    const current = day === "hoy" ? ch.programs.find((p) => p.startsAt <= now && p.endsAt > now) : undefined;
    const upcoming = ch.programs.find((p) => p.startsAt > (current ? current.startsAt : day === "hoy" ? now : new Date(0)));
    return {
      id: ch.id,
      name: ch.name,
      color: ch.color,
      category: ch.category,
      favorite: ch.favorite,
      watchUrl: ch.watchUrl,
      now: current ? progToItem(current, true) : null,
      next: upcoming ? progToItem(upcoming, false) : null,
      isDemo: ch.programs.some((p) => p.source === "DEMO"),
    };
  });

  // ── Secciones ──
  const liveItems = [...sportItems.filter((i) => i.status.code === "LIVE"), ...ytItems.filter((i) => i.status.code === "LIVE")].sort(
    (a, b) => b.rank - a.rank,
  );
  const todayItems = [
    ...sportItems.filter((i) => i.status.code !== "LIVE"),
    ...ytItems.filter((i) => ["SOON", "TODAY", "UPCOMING"].includes(i.status.code)),
  ].sort((a, b) => {
    const order = (i: FeedItem) => (i.status.code === "FINISHED" || i.status.code === "POSTPONED" ? 1 : 0);
    return order(a) - order(b) || new Date(a.startsAt!).getTime() - new Date(b.startsAt!).getTime();
  });
  const latestVideos = ytItems.filter((i) => i.status.code === "NEW_VIDEO").sort((a, b) => b.rank - a.rank);

  const isTomorrow = day === "manana";
  const sections: FeedSection[] = [
    {
      id: "live",
      title: "En vivo ahora",
      subtitle: "Partidos y transmisiones que están pasando en este momento",
      emptyText: isTomorrow ? "Mirá la grilla de mañana más abajo." : "No hay nada en vivo de lo que seguís en este momento.",
      layout: "landscape",
      items: isTomorrow ? [] : liveItems,
    },
    {
      id: "today",
      title: isTomorrow ? "Eventos de mañana" : "Próximos eventos de hoy",
      subtitle: "Deportes que seguís y streams programados",
      emptyText: "No hay eventos programados para este día.",
      layout: "landscape",
      items: todayItems,
    },
    {
      id: "episodes",
      title: "Nuevos episodios",
      subtitle: "De las series que seguís",
      emptyText: "Ninguna de tus series tiene episodios nuevos esta semana.",
      layout: "poster",
      items: episodeItems,
    },
    {
      id: "youtube",
      title: "Últimos videos de tus canales",
      subtitle: "Publicados en los últimos 7 días",
      emptyText: "Agregá canales de YouTube desde el backoffice.",
      layout: "landscape",
      items: latestVideos,
    },
    {
      id: "platforms",
      title: "Novedades en tus plataformas",
      subtitle: "Estrenos recientes en tus suscripciones",
      emptyText: "No encontramos estrenos recientes en tus plataformas.",
      layout: "poster",
      items: newItems,
    },
    {
      id: "recommended",
      title: "Recomendado para vos",
      subtitle: "Según tus géneros, idiomas e intereses",
      emptyText: "Configurá tus gustos en el backoffice para recibir recomendaciones.",
      layout: "poster",
      items: recItems.slice(0, 40),
    },
  ];

  const allItems = sections.flatMap((s) => s.items);
  const uniq = <T,>(xs: (T | null | undefined)[]) => [...new Set(xs.filter((x): x is T => Boolean(x)))];

  return {
    generatedAt: now.toISOString(),
    day,
    timezone: tz,
    region,
    sections,
    tv,
    freshness: SOURCES.map((s) => ({
      source: s,
      label: SOURCE_LABELS[s],
      health: statuses[s]?.health ?? "NEVER_RUN",
      lastSuccessAt: statuses[s]?.lastSuccessAt?.toISOString() ?? null,
      lastError: statuses[s]?.lastError ?? null,
    })),
    hasDemo: allItems.some((i) => i.isDemo) || tv.some((t) => t.isDemo),
    filters: {
      platforms: [
        ...new Map(allItems.flatMap((i) => i.platforms ?? (i.platform ? [i.platform] : [])).map((fp) => [fp.slug, fp] as const)).values(),
      ],
      genres: uniq(allItems.flatMap((i) => i.genres ?? [])).sort(),
      sports: uniq(sportItems.map((i) => i.sport)),
      channels: tv.map((t) => t.name),
    },
  };
}
