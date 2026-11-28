import "server-only";
import type { SportsProvider } from "./types";

/**
 * Registro de proveedores deportivos. Por ahora no hay ninguno: el job de
 * deportes muestra datos de ejemplo (DEMO_MODE) o queda desactivado.
 * Para sumar uno (API-Football, football-data.org, Sportradar…),
 * implementar `SportsProvider` y registrarlo acá.
 */
const providers: SportsProvider[] = [];

export function activeSportsProvider(): SportsProvider | null {
  return providers[0] ?? null;
}

export type { SportsProvider, NormalizedSportEvent } from "./types";
