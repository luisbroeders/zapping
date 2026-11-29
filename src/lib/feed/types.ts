/** Tipos del feed que recibe la landing. Todo es serializable (fechas en ISO). */

export type FeedKind = "sport" | "youtube" | "series" | "movie" | "tv";

export type StatusCode =
  | "LIVE"
  | "SOON"
  | "TODAY"
  | "UPCOMING"
  | "FINISHED"
  | "POSTPONED"
  | "NEW_EPISODE"
  | "EPISODE_TODAY"
  | "PREMIERE"
  | "AVAILABLE"
  | "NEW_VIDEO"
  | "NEXT";

export interface FeedPlatform {
  name: string;
  slug: string;
  color: string;
}

export interface FeedItem {
  id: string;
  kind: FeedKind;
  title: string;
  subtitle?: string | null;
  description?: string | null;
  imageUrl?: string | null;
  platform: FeedPlatform | null;
  startsAt?: string | null;
  endsAt?: string | null;
  status: { code: StatusCode; label: string; detail?: string | null };
  /** Etiqueta principal: género, deporte o categoría */
  category?: string | null;
  genres?: string[];
  sport?: string | null;
  channel?: string | null;
  meta?: string[];
  score?: string | null;
  /** 0..1 para programas de TV en curso */
  progress?: number | null;
  /** Botón principal (el primero de `ctas` cuando hay varios). */
  cta: { label: string; url: string } | null;
  /** Todos los botones "Ver en …" (p. ej. un partido que se ve por Disney+ y por Flow). */
  ctas?: { label: string; url: string }[];
  /** Plataformas por las que se puede ver (para filtrar); `platform` es la principal. */
  platforms?: FeedPlatform[];
  /** Canales sin plataforma asignada: se muestran solo con el nombre, sin botón. */
  channelNames?: string[];
  isDemo: boolean;
  followed?: boolean;
  rank: number;
}

export interface TvRow {
  id: string;
  name: string;
  color: string;
  category: string | null;
  favorite: boolean;
  watchUrl: string;
  now: FeedItem | null;
  next: FeedItem | null;
  isDemo: boolean;
}

export type SectionId = "live" | "today" | "episodes" | "youtube" | "platforms" | "recommended" | "tv";

export interface FeedSection {
  id: SectionId;
  title: string;
  subtitle?: string;
  emptyText: string;
  layout: "landscape" | "poster";
  items: FeedItem[];
}

export interface Freshness {
  source: string;
  label: string;
  health: string;
  lastSuccessAt: string | null;
  lastError: string | null;
}

export interface Feed {
  generatedAt: string;
  day: "hoy" | "manana";
  timezone: string;
  region: string;
  sections: FeedSection[];
  tv: TvRow[];
  freshness: Freshness[];
  hasDemo: boolean;
  filters: { platforms: FeedPlatform[]; genres: string[]; sports: string[]; channels: string[] };
}
