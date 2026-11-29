import type { SportEventStatus } from "@/db/schema";

/**
 * Duración estimada de un evento por deporte (en minutos), para calcular el
 * estado por horario cuando la fuente no informa en vivo/finalizado.
 * Las claves son sports.slug. Ajustar acá si un deporte se corta antes o después.
 */
export const SPORT_DURATION_MIN: Record<string, number> = {
  futbol: 120, // 90' + entretiempo + adicionales
  basquet: 150,
  voley: 120,
  rugby: 110,
  tenis: 180,
  automovilismo: 150,
  golf: 300,
  box: 180,
};
export const DEFAULT_DURATION_MIN = 150;

export function estimatedEnd(startsAt: Date, sportSlug: string): Date {
  const min = SPORT_DURATION_MIN[sportSlug] ?? DEFAULT_DURATION_MIN;
  return new Date(startsAt.getTime() + min * 60_000);
}

/** Programado antes de empezar, en vivo entre el inicio y el fin estimado, finalizado después. */
export function statusBySchedule(startsAt: Date, endsAt: Date, now: Date): SportEventStatus {
  const t = now.getTime();
  if (t < startsAt.getTime()) return "SCHEDULED";
  if (t < endsAt.getTime()) return "LIVE";
  return "FINISHED";
}
