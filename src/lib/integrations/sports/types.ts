import type { SportEventStatus } from "@/db/schema";

/** Evento deportivo normalizado, independiente del proveedor. */
export interface NormalizedSportEvent {
  source: "THESPORTSDB" | "DEMO" | "MANUAL";
  externalId: string;
  sportSlug: string;
  competition: string;
  competitionExternalId: string | null;
  title: string;
  homeName: string | null;
  awayName: string | null;
  homeExternalId: string | null;
  awayExternalId: string | null;
  startsAt: Date;
  status: SportEventStatus;
  statusDetail: string | null;
  scoreHome: number | null;
  scoreAway: number | null;
  venue: string | null;
  broadcasters: string[];
  imageUrl: string | null;
  description: string | null;
}

/** Contrato que cumple cualquier proveedor de datos deportivos. */
export interface SportsProvider {
  id: string;
  label: string;
  /** Eventos de un día (YYYY-MM-DD, en UTC según la fuente) para los deportes indicados. */
  fetchDay(dateKey: string, sports: { slug: string; externalName: string | null }[]): Promise<NormalizedSportEvent[]>;
}
