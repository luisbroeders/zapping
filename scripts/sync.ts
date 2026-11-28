/**
 * Sincronización manual desde la terminal.
 *   npm run sync            → todas las fuentes
 *   npm run sync -- youtube → una fuente (sports | youtube | tmdb | availability | tv)
 */
import "dotenv/config";
import { pool } from "@/db";
import { runSync } from "@/lib/sync";
import { SOURCES, type SourceId } from "@/lib/integrations/status";

const arg = process.argv[2] as SourceId | undefined;
if (arg && !SOURCES.includes(arg)) {
  console.error(`Fuente desconocida "${arg}". Opciones: ${SOURCES.join(", ")}`);
  process.exit(1);
}
runSync(arg ?? "all")
  .then((res) => {
    for (const [k, v] of Object.entries(res)) console.log(`${k.padEnd(13)} ${v.health.padEnd(9)} ${String(v.items).padStart(4)} ítems ${v.durationMs} ms${v.error ? `  — ${v.error}` : ""}`);
  })
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
