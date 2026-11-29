"use server";

import { and, eq, gte, lt, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import {
  followedSports,
  interests,
  listItems,
  platforms,
  preferences,
  sportChannelMappings,
  subscriptions,
  titles,
  tvChannels,
  tvPrograms,
  userSports,
  users,
  youtubeChannels,
} from "@/db/schema";
import { logout, requireAdmin } from "@/lib/auth";
import { integrationConfig, env } from "@/lib/env";
import { GENRE_KEYS, LANGUAGES, REGIONS } from "@/lib/genres";
import { safeExternalUrl } from "@/lib/links";
import { runSync } from "@/lib/sync";
import { SOURCES, type SourceId } from "@/lib/integrations/status";
import { parseSchedule } from "@/lib/integrations/tv/manual";
import { dateKey, zonedTimeToUtc } from "@/lib/time";
import * as yt from "@/lib/integrations/youtube";
import * as tmdb from "@/lib/integrations/tmdb";

/**
 * Server actions del backoffice. Todas:
 *  1) validan la sesión (requireAdmin) aunque el middleware ya proteja /admin,
 *  2) validan la entrada con zod,
 *  3) vuelven a la página con un mensaje (?ok= / ?error=).
 */

function back(path: string, msg: string, error = false): never {
  revalidatePath("/");
  revalidatePath(path);
  redirect(`${path}?${error ? "error" : "ok"}=${encodeURIComponent(msg)}`);
}

const checkbox = z.preprocess((v) => v === "on" || v === "true", z.boolean());
const optionalUrl = z
  .string()
  .trim()
  .transform((v) => v || null)
  .refine((v) => v === null || safeExternalUrl(v) !== null, "URL inválida (tiene que empezar con https://)");
const requiredUrl = z.string().trim().refine((v) => safeExternalUrl(v) !== null, "URL inválida (tiene que empezar con https://)");
const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Color inválido (formato #RRGGBB)");

function parse<T extends z.ZodTypeAny>(schema: T, fd: FormData, path: string): z.infer<T> {
  const obj: Record<string, unknown> = {};
  for (const [k, v] of fd.entries()) {
    if (k.startsWith("$")) continue; // campos internos de Next
    if (obj[k] !== undefined) obj[k] = ([] as unknown[]).concat(obj[k], v);
    else obj[k] = v;
  }
  const r = schema.safeParse(obj);
  if (!r.success) back(path, r.error.issues.map((i) => i.message).join(". "), true);
  return r.data;
}

const asArray = z.preprocess((v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]), z.array(z.string()));

// ───────────────────────── Sesión ─────────────────────────

export async function logoutAction() {
  await logout();
  redirect("/login");
}

// ───────────────────────── Integraciones ─────────────────────────

export async function syncAction(fd: FormData) {
  await requireAdmin();
  const source = String(fd.get("source") ?? "all");
  if (source !== "all" && !SOURCES.includes(source as SourceId)) back("/admin", "Fuente inválida", true);
  const res = await runSync(source as SourceId | "all");
  const summary = Object.entries(res)
    .map(([k, v]) => `${k}: ${v.health}${v.error ? ` (${v.error.slice(0, 80)})` : ""}`)
    .join(" · ");
  back("/admin", `Actualización terminada. ${summary}`);
}

// ───────────────────────── Plataformas ─────────────────────────

export async function updateRegionAction(fd: FormData) {
  const s = await requireAdmin();
  const { region } = parse(z.object({ region: z.enum(Object.keys(REGIONS) as [string, ...string[]]) }), fd, "/admin/plataformas");
  await db.update(users).set({ region }).where(eq(users.id, s.sub));
  back("/admin/plataformas", `Región cambiada a ${REGIONS[region]}. Corré "Actualizar" en TMDB y Disponibilidad para refrescar el catálogo.`);
}

export async function updatePlatformAction(fd: FormData) {
  const s = await requireAdmin();
  const data = parse(
    z.object({
      id: z.string().min(1),
      enabled: checkbox,
      subscribed: checkbox,
      homeUrl: requiredUrl,
      searchUrlTemplate: optionalUrl.refine((v) => v === null || v.includes("{q}") || v.includes("%7Bq%7D"), "La plantilla de búsqueda debe incluir {q}"),
      color: hexColor,
    }),
    fd,
    "/admin/plataformas",
  );
  await db
    .update(platforms)
    .set({
      enabled: data.enabled,
      homeUrl: data.homeUrl,
      searchUrlTemplate: data.searchUrlTemplate?.replace("%7Bq%7D", "{q}") ?? null,
      color: data.color,
    })
    .where(eq(platforms.id, data.id));
  if (data.subscribed) {
    await db
      .insert(subscriptions)
      .values({ userId: s.sub, platformId: data.id, active: true })
      .onConflictDoUpdate({ target: [subscriptions.userId, subscriptions.platformId], set: { active: true } });
  } else {
    await db.delete(subscriptions).where(and(eq(subscriptions.userId, s.sub), eq(subscriptions.platformId, data.id)));
  }
  back("/admin/plataformas", "Plataforma guardada");
}

export async function createPlatformAction(fd: FormData) {
  await requireAdmin();
  const data = parse(
    z.object({
      name: z.string().trim().min(2).max(60),
      kind: z.enum(["SVOD", "AVOD", "VIDEO", "SPORTS", "TV"]),
      homeUrl: requiredUrl,
      color: hexColor,
    }),
    fd,
    "/admin/plataformas",
  );
  const slug = data.name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\+/g, "-plus")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  const exists = await db.select({ id: platforms.id }).from(platforms).where(eq(platforms.slug, slug));
  if (exists.length) back("/admin/plataformas", `Ya existe una plataforma "${data.name}"`, true);
  await db.insert(platforms).values({ ...data, slug });
  back("/admin/plataformas", `Plataforma "${data.name}" agregada`);
}

// ───────────────────────── Preferencias ─────────────────────────

export async function updatePreferencesAction(fd: FormData) {
  const s = await requireAdmin();
  const weight = z.coerce.number().int().min(0).max(10);
  const data = parse(
    z.object({
      favoriteGenres: asArray,
      excludedGenres: asArray,
      languages: asArray,
      weightNewReleases: weight,
      weightTrending: weight,
      weightRecommendations: weight,
      weightAlreadyWatched: weight,
    }),
    fd,
    "/admin/preferencias",
  );
  const validG = new Set<string>(GENRE_KEYS);
  const fav = data.favoriteGenres.filter((g) => validG.has(g));
  const exc = data.excludedGenres.filter((g) => validG.has(g) && !fav.includes(g));
  const langs = data.languages.filter((l) => l in LANGUAGES);
  const values = { ...data, favoriteGenres: fav, excludedGenres: exc, languages: langs };
  await db
    .insert(preferences)
    .values({ userId: s.sub, ...values })
    .onConflictDoUpdate({ target: preferences.userId, set: values });
  back("/admin/preferencias", "Preferencias guardadas");
}

export async function addInterestAction(fd: FormData) {
  const s = await requireAdmin();
  const data = parse(
    z.object({ type: z.enum(["ACTOR", "DIRECTOR", "FRANCHISE", "TOPIC"]), name: z.string().trim().min(2).max(80) }),
    fd,
    "/admin/preferencias",
  );
  await db.insert(interests).values({ userId: s.sub, ...data }).onConflictDoNothing();
  back("/admin/preferencias", `"${data.name}" agregado a tus intereses`);
}

export async function deleteInterestAction(fd: FormData) {
  const s = await requireAdmin();
  const id = String(fd.get("id") ?? "");
  await db.delete(interests).where(and(eq(interests.id, id), eq(interests.userId, s.sub)));
  back("/admin/preferencias", "Interés eliminado");
}

// ───────────────────────── Deportes ─────────────────────────

export async function updateSportsAction(fd: FormData) {
  const s = await requireAdmin();
  const { sports: ids } = parse(z.object({ sports: asArray }), fd, "/admin/deportes");
  await db.delete(userSports).where(eq(userSports.userId, s.sub));
  if (ids.length) await db.insert(userSports).values(ids.map((sportId) => ({ userId: s.sub, sportId }))).onConflictDoNothing();
  back("/admin/deportes", "Deportes guardados");
}

export async function addFollowAction(fd: FormData) {
  const s = await requireAdmin();
  const data = parse(
    z.object({
      sportId: z.string().min(1, "Elegí un deporte"),
      type: z.enum(["COMPETITION", "TEAM", "PLAYER"]),
      name: z.string().trim().min(2, "Ingresá un nombre").max(100),
      externalId: z.string().trim().max(40).transform((v) => v || null),
      preferredPlatformId: z.string().transform((v) => v || null),
      reminderMinutes: z.coerce.number().int().min(0).max(1440).optional(),
    }),
    fd,
    "/admin/deportes",
  );
  await db
    .insert(followedSports)
    .values({ userId: s.sub, ...data, externalProvider: null })
    .onConflictDoNothing();
  back("/admin/deportes", `Ahora seguís "${data.name}". Actualizá Deportes para traer sus eventos.`);
}

export async function updateFollowAction(fd: FormData) {
  const s = await requireAdmin();
  const data = parse(
    z.object({
      id: z.string().min(1),
      preferredPlatformId: z.string().transform((v) => v || null),
      reminderMinutes: z.coerce.number().int().min(0).max(1440),
    }),
    fd,
    "/admin/deportes",
  );
  await db
    .update(followedSports)
    .set({ preferredPlatformId: data.preferredPlatformId, reminderMinutes: data.reminderMinutes })
    .where(and(eq(followedSports.id, data.id), eq(followedSports.userId, s.sub)));
  back("/admin/deportes", "Seguimiento actualizado");
}

export async function deleteFollowAction(fd: FormData) {
  const s = await requireAdmin();
  await db.delete(followedSports).where(and(eq(followedSports.id, String(fd.get("id"))), eq(followedSports.userId, s.sub)));
  back("/admin/deportes", "Seguimiento eliminado");
}

/** Canal de la agenda deportiva → plataforma. Vacío = sin plataforma (se muestra el nombre, sin botón). */
export async function updateChannelMappingAction(fd: FormData) {
  await requireAdmin();
  const data = parse(
    z.object({
      id: z.string().min(1),
      platformId: z.string().transform((v) => v || null),
    }),
    fd,
    "/admin/deportes",
  );
  if (data.platformId) {
    const [p] = await db.select({ id: platforms.id }).from(platforms).where(eq(platforms.id, data.platformId));
    if (!p) back("/admin/deportes", "Esa plataforma no existe", true);
  }
  const [row] = await db
    .update(sportChannelMappings)
    .set({ platformId: data.platformId })
    .where(eq(sportChannelMappings.id, data.id))
    .returning({ name: sportChannelMappings.channelName });
  if (!row) back("/admin/deportes", "Ese canal no existe", true);
  back("/admin/deportes", `Canal "${row.name}" actualizado`);
}

// ───────────────────────── YouTube ─────────────────────────

export async function addChannelAction(fd: FormData) {
  const s = await requireAdmin();
  const data = parse(
    z.object({
      input: z.string().trim().min(3, "Ingresá un ID de canal (UC…), un @handle o la URL del canal").max(200),
      title: z.string().trim().max(100).optional(),
      category: z.string().trim().max(40).optional(),
    }),
    fd,
    "/admin/youtube",
  );
  let values: typeof youtubeChannels.$inferInsert;
  if (integrationConfig().youtube) {
    try {
      const info = await yt.resolveChannel(data.input);
      values = { userId: s.sub, channelId: info.channelId, title: info.title, handle: info.handle, thumbnailUrl: info.thumbnailUrl, uploadsPlaylistId: info.uploadsPlaylistId, category: data.category || null };
    } catch (err) {
      back("/admin/youtube", (err as Error).message, true);
    }
  } else {
    // Sin API key solo se puede agregar por ID de canal (el RSS lo necesita).
    const id = /(UC[\w-]{22})/.exec(data.input)?.[1];
    if (!id) back("/admin/youtube", "Sin YOUTUBE_API_KEY solo se pueden agregar canales por ID (empieza con UC y tiene 24 caracteres).", true);
    values = { userId: s.sub, channelId: id, title: data.title || id, category: data.category || null };
  }
  const [{ max }] = await db
    .select({ max: sql<number>`coalesce(max(${youtubeChannels.priority}), 0)` })
    .from(youtubeChannels)
    .where(eq(youtubeChannels.userId, s.sub));
  await db
    .insert(youtubeChannels)
    .values({ ...values, priority: Number(max) + 10 })
    .onConflictDoNothing();
  await runSync("youtube");
  back("/admin/youtube", `Canal "${values.title}" agregado`);
}

export async function updateChannelAction(fd: FormData) {
  const s = await requireAdmin();
  const data = parse(
    z.object({
      id: z.string().min(1),
      category: z.string().trim().max(40).transform((v) => v || null),
      showVideos: checkbox,
      showLives: checkbox,
      showUpcoming: checkbox,
      enabled: checkbox,
    }),
    fd,
    "/admin/youtube",
  );
  const { id, ...set } = data;
  await db.update(youtubeChannels).set(set).where(and(eq(youtubeChannels.id, id), eq(youtubeChannels.userId, s.sub)));
  back("/admin/youtube", "Canal guardado");
}

export async function moveChannelAction(fd: FormData) {
  const s = await requireAdmin();
  const id = String(fd.get("id"));
  const dir = fd.get("dir") === "up" ? -1 : 1;
  const list = await db.select().from(youtubeChannels).where(eq(youtubeChannels.userId, s.sub)).orderBy(youtubeChannels.priority);
  const idx = list.findIndex((c) => c.id === id);
  const swap = list[idx + dir];
  if (idx >= 0 && swap) {
    // Renumerar para evitar empates
    const reordered = [...list];
    [reordered[idx], reordered[idx + dir]] = [reordered[idx + dir], reordered[idx]];
    for (let i = 0; i < reordered.length; i++) {
      await db.update(youtubeChannels).set({ priority: (i + 1) * 10 }).where(eq(youtubeChannels.id, reordered[i].id));
    }
  }
  back("/admin/youtube", "Orden actualizado");
}

export async function deleteChannelAction(fd: FormData) {
  const s = await requireAdmin();
  await db.delete(youtubeChannels).where(and(eq(youtubeChannels.id, String(fd.get("id"))), eq(youtubeChannels.userId, s.sub)));
  back("/admin/youtube", "Canal eliminado");
}

// ───────────────────────── Series que sigo ─────────────────────────

export async function toggleFollowTitleAction(fd: FormData) {
  const s = await requireAdmin();
  const titleId = String(fd.get("titleId"));
  const existing = await db
    .select({ id: listItems.id })
    .from(listItems)
    .where(and(eq(listItems.userId, s.sub), eq(listItems.titleId, titleId), eq(listItems.kind, "FOLLOWING")));
  if (existing.length) await db.delete(listItems).where(eq(listItems.id, existing[0].id));
  else await db.insert(listItems).values({ userId: s.sub, titleId, kind: "FOLLOWING" });
  back("/admin/series", existing.length ? "Dejaste de seguir la serie" : "Ahora seguís la serie");
}

export async function followTmdbSeriesAction(fd: FormData) {
  const s = await requireAdmin();
  const tmdbId = Number(fd.get("tmdbId"));
  if (!Number.isInteger(tmdbId) || tmdbId <= 0) back("/admin/series", "ID de TMDB inválido", true);
  try {
    const d = await tmdb.tvDetails(tmdbId);
    const n = tmdb.normalize(d, "tv")!;
    const { tmdbId: _t, type: _ty, ...set } = n;
    const [row] = await db
      .insert(titles)
      .values({ source: "TMDB", ...n })
      .onConflictDoUpdate({ target: [titles.type, titles.tmdbId], set })
      .returning({ id: titles.id });
    await db.insert(listItems).values({ userId: s.sub, titleId: row.id, kind: "FOLLOWING" }).onConflictDoNothing();
    await runSync("tmdb");
    back("/admin/series", `Ahora seguís "${n.title}"`);
  } catch (err) {
    if ((err as { digest?: string }).digest?.startsWith("NEXT_REDIRECT")) throw err;
    back("/admin/series", (err as Error).message, true);
  }
}

// ───────────────────────── Canales de TV ─────────────────────────

const channelSchema = z.object({
  name: z.string().trim().min(2).max(60),
  watchUrl: requiredUrl,
  color: hexColor,
  category: z.string().trim().max(40).transform((v) => v || null),
  favorite: checkbox,
  enabled: checkbox,
});

export async function createTvChannelAction(fd: FormData) {
  await requireAdmin();
  const data = parse(channelSchema, fd, "/admin/canales");
  const slug = data.name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  await db.insert(tvChannels).values({ ...data, slug }).onConflictDoNothing();
  back("/admin/canales", `Canal "${data.name}" agregado`);
}

export async function updateTvChannelAction(fd: FormData) {
  await requireAdmin();
  const data = parse(channelSchema.extend({ id: z.string().min(1) }), fd, "/admin/canales");
  const { id, ...set } = data;
  await db.update(tvChannels).set(set).where(eq(tvChannels.id, id));
  back("/admin/canales", "Canal guardado");
}

export async function deleteTvChannelAction(fd: FormData) {
  await requireAdmin();
  await db.delete(tvChannels).where(eq(tvChannels.id, String(fd.get("id"))));
  back("/admin/canales", "Canal eliminado");
}

export async function importScheduleAction(fd: FormData) {
  await requireAdmin();
  const channelId = String(fd.get("channelId") ?? "");
  const content = String(fd.get("content") ?? "");
  if (content.length > 100_000) back("/admin/canales", "El contenido es demasiado largo (máx. 100 KB)", true);
  const [ch] = await db.select().from(tvChannels).where(eq(tvChannels.id, channelId));
  if (!ch) back("/admin/canales", "Canal inexistente", true);

  const tz = env().APP_TIMEZONE;
  const { programs, errors } = parseSchedule(content, tz);
  if (errors.length) back(`/admin/canales`, `No se importó nada. ${errors.slice(0, 5).join(" · ")}`, true);
  if (!programs.length) back("/admin/canales", "No hay programas para importar", true);

  // Reemplaza la programación de los días incluidos en la importación (manual y de ejemplo).
  const days = [...new Set(programs.map((p) => dateKey(p.startsAt, tz)))];
  for (const d of days) {
    const [y, m, dd] = d.split("-").map(Number);
    const start = zonedTimeToUtc(y, m, dd, 0, 0, tz);
    const end = zonedTimeToUtc(y, m, dd + 1, 0, 0, tz);
    await db.delete(tvPrograms).where(and(eq(tvPrograms.channelId, channelId), gte(tvPrograms.startsAt, start), lt(tvPrograms.startsAt, end)));
  }
  await db.insert(tvPrograms).values(programs.map((p) => ({ ...p, channelId, source: "MANUAL" as const })));
  await db.update(tvChannels).set({ scheduleSource: "MANUAL" }).where(eq(tvChannels.id, channelId));
  back("/admin/canales", `${programs.length} programas importados en ${ch.name} (${days.join(", ")})`);
}

export async function clearScheduleAction(fd: FormData) {
  await requireAdmin();
  const channelId = String(fd.get("channelId") ?? "");
  await db.delete(tvPrograms).where(eq(tvPrograms.channelId, channelId));
  back("/admin/canales", "Programación borrada");
}
