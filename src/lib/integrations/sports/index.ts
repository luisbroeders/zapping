import "server-only";
import { env } from "@/lib/env";
import type { SportsProvider } from "./types";
import { theSportsDb } from "./thesportsdb";

/**
 * Registro de proveedores deportivos. Para sumar otro (API-Football,
 * football-data.org, Sportradar…), implementar `SportsProvider` y registrarlo acá.
 */
const providers: Record<string, SportsProvider> = {
  thesportsdb: theSportsDb,
};

export function activeSportsProvider(): SportsProvider | null {
  const id = env().SPORTS_PROVIDER;
  return id === "none" ? null : (providers[id] ?? null);
}

export type { SportsProvider, NormalizedSportEvent } from "./types";
