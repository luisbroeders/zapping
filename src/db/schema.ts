/**
 * Zapping · ¿Qué veo hoy? — modelo de datos (PostgreSQL + Drizzle ORM)
 *
 * Convenciones:
 * - Todas las fechas se guardan en UTC (timestamptz). La conversión a
 *   America/Argentina/Buenos_Aires se hace en la capa de presentación.
 * - Cada dato externo guarda su `source` para saber de dónde vino
 *   (DEMO, MANUAL, YOUTUBE, TMDB, JUSTWATCH…).
 * - Los géneros se guardan como claves normalizadas (ver src/lib/genres.ts).
 */
import { relations, sql } from "drizzle-orm";
import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());
const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });
const createdAt = () => ts("created_at").notNull().defaultNow();
const updatedAt = () =>
  ts("updated_at")
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

// ───────────────────────── Enums ─────────────────────────

export const roleEnum = pgEnum("role", ["ADMIN", "VIEWER"]);
export const platformKindEnum = pgEnum("platform_kind", ["SVOD", "AVOD", "VIDEO", "SPORTS", "TV"]);
export const offerTypeEnum = pgEnum("offer_type", ["FLATRATE", "FREE", "ADS", "RENT", "BUY"]);
export const dataSourceEnum = pgEnum("data_source", [
  "DEMO",
  "MANUAL",
  "YOUTUBE",
  "YOUTUBE_RSS",
  "TMDB",
  "JUSTWATCH",
  "OLE",
]);
export const titleTypeEnum = pgEnum("title_type", ["MOVIE", "SERIES"]);
export const sportEventStatusEnum = pgEnum("sport_event_status", [
  "SCHEDULED",
  "LIVE",
  "FINISHED",
  "POSTPONED",
  "CANCELLED",
]);
export const liveStatusEnum = pgEnum("live_status", ["NONE", "LIVE", "UPCOMING", "COMPLETED"]);
export const followTypeEnum = pgEnum("follow_type", ["COMPETITION", "TEAM", "PLAYER"]);
export const interestTypeEnum = pgEnum("interest_type", ["ACTOR", "DIRECTOR", "FRANCHISE", "TOPIC"]);
export const listKindEnum = pgEnum("list_kind", ["WATCHLIST", "FOLLOWING", "FAVORITE"]);
export const integrationHealthEnum = pgEnum("integration_health", [
  "OK",
  "ERROR",
  "DEMO",
  "DISABLED",
  "NEVER_RUN",
]);

export type DataSource = (typeof dataSourceEnum.enumValues)[number];
export type SportEventStatus = (typeof sportEventStatusEnum.enumValues)[number];
export type LiveStatus = (typeof liveStatusEnum.enumValues)[number];
export type OfferType = (typeof offerTypeEnum.enumValues)[number];
export type IntegrationHealth = (typeof integrationHealthEnum.enumValues)[number];

// ───────────────────────── Usuario ─────────────────────────

export const users = pgTable("users", {
  id: id(),
  email: text("email").notNull().unique(),
  name: text("name"),
  passwordHash: text("password_hash").notNull(),
  role: roleEnum("role").notNull().default("ADMIN"),
  timezone: text("timezone").notNull().default("America/Argentina/Buenos_Aires"),
  region: text("region").notNull().default("AR"), // ISO 3166-1 alfa-2
  language: text("language").notNull().default("es-AR"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

// ───────────────────── Plataformas y suscripciones ─────────────────────

export const platforms = pgTable("streaming_platforms", {
  id: id(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  kind: platformKindEnum("kind").notNull(),
  homeUrl: text("home_url").notNull(),
  /** Plantilla de búsqueda oficial con {q} como placeholder (opcional). */
  searchUrlTemplate: text("search_url_template"),
  logoUrl: text("logo_url"),
  color: text("color").notNull().default("#64748b"),
  /** IDs externos para mapear disponibilidad; la sync de TMDB los completa por nombre. */
  tmdbProviderId: integer("tmdb_provider_id"),
  justwatchProviderId: integer("justwatch_provider_id"),
  enabled: boolean("enabled").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(100),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const subscriptions = pgTable(
  "user_subscriptions",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    platformId: text("platform_id")
      .notNull()
      .references(() => platforms.id, { onDelete: "cascade" }),
    active: boolean("active").notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("user_platform_uq").on(t.userId, t.platformId)],
);

// ───────────────────── Preferencias de contenido ─────────────────────

export const preferences = pgTable("content_preferences", {
  id: id(),
  userId: text("user_id")
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: "cascade" }),
  favoriteGenres: text("favorite_genres").array().notNull().default(sql`'{}'::text[]`),
  excludedGenres: text("excluded_genres").array().notNull().default(sql`'{}'::text[]`),
  languages: text("languages").array().notNull().default(sql`'{}'::text[]`), // ISO 639-1
  /** Pesos 0–10 para el ranking del feed. */
  weightNewReleases: integer("weight_new_releases").notNull().default(7),
  weightTrending: integer("weight_trending").notNull().default(5),
  weightRecommendations: integer("weight_recommendations").notNull().default(6),
  weightAlreadyWatched: integer("weight_already_watched").notNull().default(0),
  updatedAt: updatedAt(),
});

export const interests = pgTable(
  "followed_interests",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: interestTypeEnum("type").notNull(),
    name: text("name").notNull(),
    tmdbId: integer("tmdb_id"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("interest_uq").on(t.userId, t.type, t.name)],
);

// ───────────────────────── Deportes ─────────────────────────

export const sports = pgTable("sports", {
  id: id(),
  slug: text("slug").notNull().unique(), // futbol, tenis, basquet, automovilismo
  name: text("name").notNull(),
  /** Nombre del deporte en el proveedor de datos deportivos. */
  externalName: text("external_name"),
  icon: text("icon"),
  sortOrder: integer("sort_order").notNull().default(100),
});

export const userSports = pgTable(
  "user_sports",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    sportId: text("sport_id")
      .notNull()
      .references(() => sports.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.userId, t.sportId] })],
);

/** Ligas, torneos, equipos o jugadores que sigo. */
export const followedSports = pgTable(
  "followed_sport_entities",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    sportId: text("sport_id")
      .notNull()
      .references(() => sports.id, { onDelete: "cascade" }),
    type: followTypeEnum("type").notNull(),
    name: text("name").notNull(),
    externalProvider: dataSourceEnum("external_provider"),
    /** ID de la liga, equipo o jugador en el proveedor de datos deportivos. */
    externalId: text("external_id"),
    preferredPlatformId: text("preferred_platform_id").references(() => platforms.id, {
      onDelete: "set null",
    }),
    /** Aviso previo en minutos (las notificaciones son una iteración futura). */
    reminderMinutes: integer("reminder_minutes"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("followed_sport_uq").on(t.userId, t.sportId, t.type, t.name)],
);

export const sportEvents = pgTable(
  "sport_events",
  {
    id: id(),
    source: dataSourceEnum("source").notNull(),
    externalId: text("external_id").notNull(),
    sportId: text("sport_id")
      .notNull()
      .references(() => sports.id, { onDelete: "cascade" }),
    competition: text("competition").notNull(),
    competitionExternalId: text("competition_external_id"),
    title: text("title").notNull(),
    homeName: text("home_name"),
    awayName: text("away_name"),
    homeExternalId: text("home_external_id"),
    awayExternalId: text("away_external_id"),
    startsAt: ts("starts_at").notNull(),
    endsAt: ts("ends_at"),
    status: sportEventStatusEnum("status").notNull().default("SCHEDULED"),
    statusDetail: text("status_detail"),
    scoreHome: integer("score_home"),
    scoreAway: integer("score_away"),
    venue: text("venue"),
    broadcasters: text("broadcasters").array().notNull().default(sql`'{}'::text[]`),
    /** Canales tal como los informa el proveedor (slug + nombre). La plataforma se resuelve al leer, con sport_channel_mappings. */
    channels: jsonb("channels").$type<{ slug: string; name: string }[]>().notNull().default(sql`'[]'::jsonb`),
    platformId: text("platform_id").references(() => platforms.id, { onDelete: "set null" }),
    watchUrl: text("watch_url"),
    imageUrl: text("image_url"),
    description: text("description"),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("sport_event_source_uq").on(t.source, t.externalId),
    index("sport_event_starts_idx").on(t.startsAt),
  ],
);

/**
 * Mapeo canal del proveedor deportivo → plataforma (editable en el backoffice).
 * La sync da de alta cada canal nuevo que detecta; sin plataforma, el canal se
 * muestra solo con su nombre, sin botón "Ver en".
 */
export const sportChannelMappings = pgTable(
  "sport_channel_mappings",
  {
    id: id(),
    source: dataSourceEnum("source").notNull(),
    channelSlug: text("channel_slug").notNull(),
    channelName: text("channel_name").notNull(),
    platformId: text("platform_id").references(() => platforms.id, { onDelete: "set null" }),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("sport_channel_mapping_uq").on(t.source, t.channelSlug)],
);

// ───────────────────────── YouTube ─────────────────────────

export const youtubeChannels = pgTable(
  "youtube_channels",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    channelId: text("channel_id").notNull(), // UC…
    handle: text("handle"), // @canal
    title: text("title").notNull(),
    thumbnailUrl: text("thumbnail_url"),
    uploadsPlaylistId: text("uploads_playlist_id"),
    category: text("category"),
    priority: integer("priority").notNull().default(100), // menor = más arriba
    showVideos: boolean("show_videos").notNull().default(true),
    showLives: boolean("show_lives").notNull().default(true),
    showUpcoming: boolean("show_upcoming").notNull().default(true),
    enabled: boolean("enabled").notNull().default(true),
    isDemo: boolean("is_demo").notNull().default(false),
    lastSyncedAt: ts("last_synced_at"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("yt_channel_uq").on(t.userId, t.channelId)],
);

export const youtubeVideos = pgTable(
  "youtube_videos",
  {
    id: text("id").primaryKey(), // videoId
    channelRefId: text("channel_ref_id")
      .notNull()
      .references(() => youtubeChannels.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    description: text("description"),
    thumbnailUrl: text("thumbnail_url"),
    publishedAt: ts("published_at").notNull(),
    durationSec: integer("duration_sec"),
    liveStatus: liveStatusEnum("live_status").notNull().default("NONE"),
    scheduledStart: ts("scheduled_start"),
    actualStart: ts("actual_start"),
    actualEnd: ts("actual_end"),
    concurrentViewers: integer("concurrent_viewers"),
    source: dataSourceEnum("source").notNull(),
    updatedAt: updatedAt(),
  },
  (t) => [index("yt_video_published_idx").on(t.publishedAt), index("yt_video_live_idx").on(t.liveStatus)],
);

// ───────────────────── Películas, series y disponibilidad ─────────────────────

export const titles = pgTable(
  "titles",
  {
    id: id(),
    source: dataSourceEnum("source").notNull(),
    tmdbId: integer("tmdb_id"),
    justwatchId: integer("justwatch_id"),
    type: titleTypeEnum("type").notNull(),
    title: text("title").notNull(),
    originalTitle: text("original_title"),
    year: integer("year"),
    genres: text("genres").array().notNull().default(sql`'{}'::text[]`),
    overview: text("overview"),
    posterUrl: text("poster_url"),
    backdropUrl: text("backdrop_url"),
    originalLanguage: text("original_language"),
    releaseDate: ts("release_date"),
    popularity: doublePrecision("popularity"),
    voteAverage: doublePrecision("vote_average"),
    isTrending: boolean("is_trending").notNull().default(false),
    // Series
    latestSeason: integer("latest_season"),
    lastEpisodeAirDate: ts("last_episode_air_date"),
    lastEpisodeLabel: text("last_episode_label"), // "T2 · E5"
    nextEpisodeAirDate: ts("next_episode_air_date"),
    nextEpisodeLabel: text("next_episode_label"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("title_tmdb_uq").on(t.type, t.tmdbId), index("title_release_idx").on(t.releaseDate)],
);

export const availabilities = pgTable(
  "availabilities",
  {
    id: id(),
    titleId: text("title_id")
      .notNull()
      .references(() => titles.id, { onDelete: "cascade" }),
    platformId: text("platform_id")
      .notNull()
      .references(() => platforms.id, { onDelete: "cascade" }),
    region: text("region").notNull(),
    offerType: offerTypeEnum("offer_type").notNull().default("FLATRATE"),
    /** Deep link oficial si la fuente lo provee (JustWatch). */
    url: text("url"),
    source: dataSourceEnum("source").notNull(),
    availableSince: ts("available_since"),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("availability_uq").on(t.titleId, t.platformId, t.region, t.offerType),
    index("availability_region_idx").on(t.region),
  ],
);

export const listItems = pgTable(
  "list_items",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    titleId: text("title_id")
      .notNull()
      .references(() => titles.id, { onDelete: "cascade" }),
    kind: listKindEnum("kind").notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("list_item_uq").on(t.userId, t.titleId, t.kind)],
);

/** Iteración futura: "Continuar viendo" y no recomendar lo ya visto. */
export const watchHistory = pgTable(
  "watch_history",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    titleId: text("title_id").references(() => titles.id, { onDelete: "set null" }),
    externalRef: text("external_ref"),
    season: integer("season"),
    episode: integer("episode"),
    progress: doublePrecision("progress"),
    watchedAt: ts("watched_at").notNull().defaultNow(),
  },
  (t) => [index("watch_history_user_idx").on(t.userId, t.watchedAt)],
);

// ───────────────────────── TV en vivo ─────────────────────────

export const tvChannels = pgTable("tv_channels", {
  id: id(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  logoUrl: text("logo_url"),
  watchUrl: text("watch_url").notNull(),
  color: text("color").notNull().default("#334155"),
  category: text("category"),
  enabled: boolean("enabled").notNull().default(true),
  favorite: boolean("favorite").notNull().default(false),
  sortOrder: integer("sort_order").notNull().default(100),
  scheduleSource: dataSourceEnum("schedule_source").notNull().default("MANUAL"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const tvPrograms = pgTable(
  "tv_programs",
  {
    id: id(),
    channelId: text("channel_id")
      .notNull()
      .references(() => tvChannels.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    description: text("description"),
    category: text("category"),
    startsAt: ts("starts_at").notNull(),
    endsAt: ts("ends_at").notNull(),
    source: dataSourceEnum("source").notNull().default("MANUAL"),
    createdAt: createdAt(),
  },
  (t) => [index("tv_program_channel_idx").on(t.channelId, t.startsAt)],
);

// ───────────────────── Operación: caché y estado de integraciones ─────────────────────

export const apiCache = pgTable("api_cache", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  expiresAt: ts("expires_at").notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const integrationStatus = pgTable("integration_status", {
  source: text("source").primaryKey(), // youtube | tmdb | justwatch | sports | tv
  health: integrationHealthEnum("health").notNull().default("NEVER_RUN"),
  lastRunAt: ts("last_run_at"),
  lastSuccessAt: ts("last_success_at"),
  lastError: text("last_error"),
  itemsUpdated: integer("items_updated").notNull().default(0),
  durationMs: integer("duration_ms"),
  updatedAt: updatedAt(),
});

export const integrationLogs = pgTable(
  "integration_logs",
  {
    id: id(),
    source: text("source").notNull(),
    ok: boolean("ok").notNull(),
    message: text("message").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("integration_log_idx").on(t.source, t.createdAt)],
);

// ───────────────────────── Relaciones ─────────────────────────

export const sportEventsRelations = relations(sportEvents, ({ one }) => ({
  sport: one(sports, { fields: [sportEvents.sportId], references: [sports.id] }),
  platform: one(platforms, { fields: [sportEvents.platformId], references: [platforms.id] }),
}));

export const youtubeVideosRelations = relations(youtubeVideos, ({ one }) => ({
  channel: one(youtubeChannels, { fields: [youtubeVideos.channelRefId], references: [youtubeChannels.id] }),
}));

export const youtubeChannelsRelations = relations(youtubeChannels, ({ many }) => ({
  videos: many(youtubeVideos),
}));

export const titlesRelations = relations(titles, ({ many }) => ({
  availabilities: many(availabilities),
  listItems: many(listItems),
}));

export const availabilitiesRelations = relations(availabilities, ({ one }) => ({
  title: one(titles, { fields: [availabilities.titleId], references: [titles.id] }),
  platform: one(platforms, { fields: [availabilities.platformId], references: [platforms.id] }),
}));

export const listItemsRelations = relations(listItems, ({ one }) => ({
  title: one(titles, { fields: [listItems.titleId], references: [titles.id] }),
}));

export const tvChannelsRelations = relations(tvChannels, ({ many }) => ({
  programs: many(tvPrograms),
}));

export const tvProgramsRelations = relations(tvPrograms, ({ one }) => ({
  channel: one(tvChannels, { fields: [tvPrograms.channelId], references: [tvChannels.id] }),
}));

export const followedSportsRelations = relations(followedSports, ({ one }) => ({
  sport: one(sports, { fields: [followedSports.sportId], references: [sports.id] }),
  preferredPlatform: one(platforms, { fields: [followedSports.preferredPlatformId], references: [platforms.id] }),
}));

export const subscriptionsRelations = relations(subscriptions, ({ one }) => ({
  platform: one(platforms, { fields: [subscriptions.platformId], references: [platforms.id] }),
}));
