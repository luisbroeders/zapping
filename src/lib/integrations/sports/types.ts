import type { DataSource, SportEventStatus } from "@/db/schema";

/** Canal tal como lo informa el proveedor. La plataforma se resuelve con sport_channel_mappings. */
export interface ProviderChannel {
  slug: string;
  name: string;
}

/** Evento deportivo normalizado, independiente del proveedor. */
export interface NormalizedSportEvent {
  source: DataSource;
  externalId: string;
  /** Coincide con sports.slug; si no existe, la sync crea el deporte con `sportName`. */
  sportSlug: string;
  sportName: string;
  competition: string;
  competitionExternalId: string | null;
  title: string;
  homeName: string | null;
  awayName: string | null;
  homeExternalId: string | null;
  awayExternalId: string | null;
  startsAt: Date;
  /** Fin estimado (las fuentes de agenda no informan el fin real). */
  endsAt: Date | null;
  status: SportEventStatus;
  statusDetail: string | null;
  scoreHome: number | null;
  scoreAway: number | null;
  venue: string | null;
  channels: ProviderChannel[];
  imageUrl: string | null;
  description: string | null;
}

/** Contrato que cumple cualquier proveedor de datos deportivos. */
export interface SportsProvider {
  id: string;
  label: string;
  /** Fuente con la que se guardan los eventos y los canales detectados. */
  source: DataSource;
  /**
   * Todos los eventos que el proveedor expone en este momento (sin filtrar por seguimientos).
   * `stale` indica que la fuente falló y se devolvió lo último guardado en caché.
   */
  fetchEvents(): Promise<{ events: NormalizedSportEvent[]; stale: boolean }>;
}
