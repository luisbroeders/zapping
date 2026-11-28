import "server-only";
import { z } from "zod";

/**
 * Variables de entorno del servidor. Ninguna de estas se expone al navegador:
 * solo las que empiezan con NEXT_PUBLIC_ llegan al cliente, y acá no hay ninguna secreta.
 */
const schema = z.object({
  DATABASE_URL: z.string().min(1),
  AUTH_SECRET: z.string().min(32, "AUTH_SECRET debe tener al menos 32 caracteres"),
  CRON_SECRET: z.string().optional(),
  DEMO_MODE: z
    .enum(["true", "false"])
    .default("true")
    .transform((v) => v === "true"),
  LANDING_REQUIRES_LOGIN: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
  DEFAULT_REGION: z.string().length(2).default("AR"),
  APP_TIMEZONE: z.string().default("America/Argentina/Buenos_Aires"),

  YOUTUBE_API_KEY: z.string().optional(),
  YOUTUBE_SEARCH_LIVE: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),

  TMDB_READ_ACCESS_TOKEN: z.string().optional(),
  TMDB_API_KEY: z.string().optional(),
  TMDB_LANGUAGE: z.string().default("es-AR"),

  JUSTWATCH_PARTNER_TOKEN: z.string().optional(),
  JUSTWATCH_LOCALE: z.string().default("es_AR"),

  THESPORTSDB_API_KEY: z.string().optional(),
  SPORTS_PROVIDER: z.enum(["thesportsdb", "none"]).default("thesportsdb"),
});

export type Env = z.infer<typeof schema>;

let cached: Env | null = null;

export function env(): Env {
  if (cached) return cached;
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Configuración inválida en variables de entorno: ${issues}`);
  }
  // Tratar strings vacíos como "no configurado"
  const e = parsed.data;
  for (const k of Object.keys(e) as (keyof Env)[]) {
    if (e[k] === "") (e as Record<string, unknown>)[k] = undefined;
  }
  cached = e;
  return e;
}

/** Qué integraciones tienen credenciales. Nunca devuelve los valores. */
export function integrationConfig() {
  const e = env();
  return {
    youtube: Boolean(e.YOUTUBE_API_KEY),
    tmdb: Boolean(e.TMDB_READ_ACCESS_TOKEN || e.TMDB_API_KEY),
    justwatch: Boolean(e.JUSTWATCH_PARTNER_TOKEN),
    // TheSportsDB tiene una clave pública de prueba ("123"); con clave propia se habilitan más datos.
    sports: e.SPORTS_PROVIDER !== "none",
    sportsHasOwnKey: Boolean(e.THESPORTSDB_API_KEY),
    tv: true, // la grilla manual siempre está disponible
  };
}
