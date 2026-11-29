import "server-only";
import { ole } from "./ole";
import type { SportsProvider } from "./types";

/**
 * Registro de proveedores deportivos. Se usa el primero de la lista.
 * Para sumar otro (API-Football, football-data.org, Sportradar…),
 * implementar `SportsProvider` y agregarlo acá.
 */
const providers: SportsProvider[] = [ole];

export function activeSportsProvider(): SportsProvider | null {
  return providers[0] ?? null;
}

export type { SportsProvider, NormalizedSportEvent, ProviderChannel } from "./types";
